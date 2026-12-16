(() => {
  const DEFAULT_FONT = 'bold 30px Figtree';
  const DEFAULT_FONT_URL = 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;700&display=swap';
  const SEGMENTS_X = 32;
  const SEGMENTS_Y = 24;
  const INTRO_SECONDS = 1.4;
  const WORLD_HEIGHT = 16.57;
  const CLASSES = {
    root: 'circular-gallery',
    canvas: 'circular-gallery-canvas',
    labels: 'circular-gallery-labels',
    label: 'circular-gallery-label',
    caption: 'circular-gallery-caption',
    captionText: 'circular-gallery-caption-text',
    close: 'circular-gallery-close',
    hidden: 'circular-gallery-hidden'
  };
  const STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

  const VERTEX = `#version 300 es
in vec2 aPosition;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uAngle;
uniform float uPad;
uniform float uWave;
uniform float uWaveTime;
uniform float uFocal;
out vec2 vLocal;
void main() {
  vec2 local = aPosition * (uSize + 2.0 * uPad);
  vec2 unit = local / max(uSize, vec2(1.0));
  float z = uWave * (sin(unit.x * 4.0 + uWaveTime) + cos(unit.y * 2.0 + uWaveTime)) * 0.5;
  float depth = uFocal / max(uFocal - z, 1.0);
  float c = cos(uAngle);
  float s = sin(uAngle);
  vec2 turned = vec2(c * local.x - s * local.y, s * local.x + c * local.y);
  vLocal = local;
  gl_Position = vec4((uCenter + turned * depth) / (uResolution * 0.5), 0.0, 1.0);
}`;

  const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec2 uSize;
uniform float uRadius;
uniform float uImageAspect;
uniform float uReady;
uniform vec3 uPlaceholder;
uniform float uGray;
uniform float uDim;
uniform float uAlpha;
uniform float uRing;
uniform vec3 uRingColor;
uniform float uRingWidth;
uniform float uRingGap;
uniform float uFade;
uniform float uShadow;
uniform float uBlur;
uniform vec2 uShadowOffset;
in vec2 vLocal;
out vec4 outColor;

float roundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float edgeFade() {
  if (uFade <= 0.0) return 1.0;
  float u = gl_FragCoord.x / uResolution.x;
  return smoother(u / uFade) * smoother((1.0 - u) / uFade);
}

void main() {
  vec2 extent = uSize * 0.5;
  if (uShadow > 0.0) {
    float d = roundBox(vLocal - uShadowOffset, extent, uRadius);
    float a = uShadow * (1.0 - smoothstep(-uBlur, uBlur, d)) * uAlpha * edgeFade();
    outColor = vec4(0.0, 0.0, 0.0, a);
    return;
  }
  float d = roundBox(vLocal, extent, uRadius);
  float pixel = max(length(vec2(dFdx(d), dFdy(d))), 1e-4);
  float cover = clamp(0.5 - d / pixel, 0.0, 1.0);
  vec2 uv = vLocal / uSize + 0.5;
  float aspect = uSize.x / uSize.y;
  vec2 crop = aspect > uImageAspect ? vec2(1.0, uImageAspect / aspect) : vec2(aspect / uImageAspect, 1.0);
  vec3 image = texture(uTexture, (uv - 0.5) * crop + 0.5).rgb;
  vec3 color = mix(uPlaceholder, image, uReady);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(color, vec3(luma), uGray) * (1.0 - uDim);
  float body = cover * mix(0.08, 1.0, uReady);
  float band = abs(d - uRingGap - uRingWidth * 0.5) - uRingWidth * 0.5;
  float ring = clamp(0.5 - band / pixel, 0.0, 1.0) * uRing;
  vec4 card = vec4(color * body, body);
  vec4 outline = vec4(uRingColor * ring, ring);
  outColor = (card + outline * (1.0 - card.a)) * uAlpha * edgeFade();
}`;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = value => value * value * (3 - 2 * value);
  const wrap = (value, length) => ((value % length) + length) % length;

  function deriveFontFamilyFromUrl(url) {
    const fileName = (url.split('/').pop() || 'custom-font').split('?')[0];
    const base = fileName.replace(/\.(woff2?|ttf|otf|eot)$/i, '');
    return base.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'CircularGalleryFont';
  }

  async function loadFontFromStylesheet(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch font stylesheet (${response.status})`);
    const cssText = await response.text();
    const faceBlocks = cssText.match(/@font-face\s*{[^}]*}/g) || [];
    let family = null;
    const fontFaces = [];
    for (const block of faceBlocks) {
      const familyMatch = block.match(/font-family:\s*['"]?([^;'"]+)['"]?/);
      const urlMatch = block.match(/url\(\s*['"]?([^'")]+)['"]?\s*\)/);
      if (!familyMatch || !urlMatch) continue;
      family = familyMatch[1].trim();
      const descriptors = {};
      const weightMatch = block.match(/font-weight:\s*([^;]+);/);
      const styleMatch = block.match(/font-style:\s*([^;]+);/);
      const rangeMatch = block.match(/unicode-range:\s*([^;]+);/);
      if (weightMatch) descriptors.weight = weightMatch[1].trim();
      if (styleMatch) descriptors.style = styleMatch[1].trim();
      if (rangeMatch) descriptors.unicodeRange = rangeMatch[1].trim();
      fontFaces.push(new FontFace(family, `url(${urlMatch[1]})`, descriptors));
    }
    if (!family) throw new Error('No @font-face rule found in the stylesheet');
    await Promise.allSettled(
      fontFaces.map(async face => {
        await face.load();
        document.fonts.add(face);
      })
    );
    return family;
  }

  async function loadFontFromFile(url) {
    const family = deriveFontFamilyFromUrl(url);
    const fontFace = new FontFace(family, `url(${url})`);
    await fontFace.load();
    document.fonts.add(fontFace);
    return family;
  }

  async function resolveFont(font, fontUrl) {
    const url = fontUrl || (font === DEFAULT_FONT ? DEFAULT_FONT_URL : null);
    if (!url) return font;
    try {
      const isStylesheet = url.includes('fonts.googleapis.com') || /\.css(\?.*)?$/i.test(url);
      const family = isStylesheet ? await loadFontFromStylesheet(url) : await loadFontFromFile(url);
      const sizeMatch = font.match(/^\s*(.*?\d+px)/);
      return `${sizeMatch ? sizeMatch[1].trim() : 'bold 30px'} "${family}"`;
    } catch {
      return font;
    }
  }

  const fontScale = font => {
    const match = String(font).match(/(\d+(?:\.\d+)?)px/);
    return match ? parseFloat(match[1]) / 30 : 1;
  };

  const compile = (gl, type, source) => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };

  const link = gl => {
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) uniforms[info.name] = gl.getUniformLocation(program, info.name);
    }
    return { program, uniforms };
  };

  const normalizeSettings = (options = {}, prev = {}) => {
    const rawItems = options.items !== undefined ? options.items : prev.items;
    const items = Array.isArray(rawItems) && rawItems.length ? rawItems : [];
    const font = options.font !== undefined ? options.font : prev.font ?? DEFAULT_FONT;
    const fontUrl = options.fontUrl !== undefined ? options.fontUrl : prev.fontUrl;
    return {
      items,
      bend: options.bend !== undefined ? options.bend : prev.bend ?? 3,
      textColor: options.textColor !== undefined ? options.textColor : prev.textColor ?? '#ffffff',
      borderRadius: clamp(options.borderRadius ?? prev.borderRadius ?? 0.05, 0, 0.5),
      font,
      fontUrl,
      scrollSpeed: Math.max(0, options.scrollSpeed ?? prev.scrollSpeed ?? 2),
      scrollEase: clamp(options.scrollEase ?? prev.scrollEase ?? 0.05, 0.001, 1),
      itemSize: clamp(options.itemSize ?? prev.itemSize ?? 1, 0.2, 2),
      itemAspect: clamp(options.itemAspect ?? prev.itemAspect ?? 0.78, 0.2, 5),
      gap: Math.max(0, options.gap ?? prev.gap ?? 0.26),
      wave: Math.max(0, options.wave ?? prev.wave ?? 1),
      fadeEdges: clamp(options.fadeEdges ?? prev.fadeEdges ?? 0.12, 0, 0.5),
      shadow: clamp(options.shadow ?? prev.shadow ?? 0.25, 0, 1),
      grayscale: options.grayscale ?? prev.grayscale ?? false,
      showTitles: options.showTitles ?? prev.showTitles ?? true,
      snap: options.snap ?? prev.snap ?? true,
      autoScroll: options.autoScroll ?? prev.autoScroll ?? 0,
      openOnClick: options.openOnClick ?? prev.openOnClick ?? true,
      intro: options.intro ?? prev.intro ?? true,
      onItemClick: options.onItemClick ?? prev.onItemClick,
      onActiveChange: options.onActiveChange ?? prev.onActiveChange,
      dpr: options.dpr !== undefined ? options.dpr : prev.dpr,
      className: options.className ?? prev.className ?? ''
    };
  };

  function createCircularGallery(mountNode, options = {}) {
    let settings = normalizeSettings(options);
    let currentFont = settings.font;
    let activeIndex = 0;
    let isOpen = false;
    let alive = true;

    const container = document.createElement('div');
    container.className = `${CLASSES.root}${settings.className ? ` ${settings.className}` : ''}`;
    container.style.color = settings.textColor;
    container.setAttribute('role', 'region');
    container.setAttribute('aria-roledescription', 'carousel');
    container.setAttribute('aria-label', 'Interests gallery');

    const canvas = document.createElement('canvas');
    canvas.className = CLASSES.canvas;
    canvas.setAttribute('aria-hidden', 'true');

    const labelLayer = document.createElement('div');
    labelLayer.className = CLASSES.labels;
    labelLayer.setAttribute('aria-hidden', 'true');

    const caption = document.createElement('div');
    caption.className = CLASSES.caption;
    caption.setAttribute('aria-hidden', 'true');

    const captionText = document.createElement('p');
    captionText.className = CLASSES.captionText;
    caption.appendChild(captionText);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = CLASSES.close;
    closeBtn.setAttribute('data-gallery-close', '');
    closeBtn.tabIndex = -1;
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 4l10 10M14 4L4 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>';

    const hiddenList = document.createElement('ul');
    hiddenList.className = CLASSES.hidden;
    hiddenList.setAttribute('data-gallery-list', '');

    const liveRegion = document.createElement('div');
    liveRegion.className = CLASSES.hidden;
    liveRegion.setAttribute('aria-live', 'polite');

    container.append(canvas, labelLayer, caption, closeBtn, hiddenList, liveRegion);
    mountNode.appendChild(container);

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false
    });
    if (!gl) {
      container.remove();
      return null;
    }

    const program = link(gl);
    if (!program) {
      container.remove();
      return null;
    }
    const u = program.uniforms;

    const vertices = [];
    for (let y = 0; y <= SEGMENTS_Y; y++) {
      for (let x = 0; x <= SEGMENTS_X; x++) vertices.push(x / SEGMENTS_X - 0.5, y / SEGMENTS_Y - 0.5);
    }
    const indices = [];
    for (let y = 0; y < SEGMENTS_Y; y++) {
      for (let x = 0; x < SEGMENTS_X; x++) {
        const a = y * (SEGMENTS_X + 1) + x;
        const b = a + 1;
        const c = a + SEGMENTS_X + 1;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    const blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const colorCache = new Map();
    const parse = value => {
      const key = String(value);
      if (colorCache.has(key)) return colorCache.get(key);
      let rgb = [1, 1, 1];
      if (probe) {
        probe.clearRect(0, 0, 1, 1);
        probe.fillStyle = '#ffffff';
        probe.fillStyle = key;
        probe.fillRect(0, 0, 1, 1);
        const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
        rgb = [r / 255, g / 255, b / 255];
      }
      colorCache.set(key, rgb);
      return rgb;
    };

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const textures = new Map();
    const view = { width: 1, height: 1, ratio: 1 };
    const state = {
      scroll: 0,
      target: 0,
      velocity: 0,
      open: 0,
      openTarget: 0,
      intro: settings.intro && !reduce ? 0 : 1,
      waveTime: 0,
      ring: 0,
      keyboard: false,
      hovered: null,
      hover: new Map(),
      focus: new Map(),
      drag: null,
      lastInput: 0,
      active: 0,
      spacing: 1
    };
    let cards = [];
    let pool = [];
    let buttons = [];
    let raf = 0;
    let last = 0;
    let visible = true;
    let snapTimer = 0;
    let lastItems = null;
    let typing = false;

    const syncAriaState = () => {
      const count = settings.items.length;
      const current = settings.items[activeIndex % Math.max(1, count)] || settings.items[0];
      caption.setAttribute('aria-hidden', String(!isOpen));
      captionText.textContent = current?.description || '';
      if (isOpen) {
        closeBtn.setAttribute('data-visible', '');
        closeBtn.tabIndex = 0;
      } else {
        closeBtn.removeAttribute('data-visible');
        closeBtn.tabIndex = -1;
      }
      buttons.forEach((btn, idx) => {
        btn.tabIndex = idx === activeIndex ? 0 : -1;
        if (idx === activeIndex) btn.setAttribute('aria-current', 'true');
        else btn.removeAttribute('aria-current');
      });
      liveRegion.textContent = isOpen && current ? `${current.text || current.alt || 'Image'} opened` : '';
    };

    const rebuildButtons = () => {
      hiddenList.replaceChildren();
      buttons = [];
      const count = settings.items.length;
      settings.items.forEach((item, index) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = item.text || item.alt || `Image ${index + 1}`;
        btn.setAttribute('aria-label', `${item.text || item.alt || 'Image'}, ${index + 1} of ${count}`);
        btn.addEventListener('focus', () => setSlot(slotFor(index), false));
        btn.addEventListener('click', () => openSlot(slotFor(index)));
        li.appendChild(btn);
        hiddenList.appendChild(li);
        buttons.push(btn);
      });
      syncAriaState();
    };

    const textureFor = url => {
      const existing = textures.get(url);
      if (existing) return existing;
      const entry = { texture: null, aspect: 1, ready: 0, loaded: false };
      textures.set(url, entry);
      const image = new Image();
      if (!/^data:/i.test(url)) image.crossOrigin = 'anonymous';
      image.decoding = 'async';
      image.onload = () => {
        if (!textures.has(url) || !alive) return;
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (anisotropy) {
          const max = gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
          gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
        }
        entry.texture = texture;
        entry.aspect = image.naturalWidth / Math.max(1, image.naturalHeight);
        entry.loaded = true;
        wake();
      };
      image.src = url;
      return entry;
    };

    const prune = list => {
      const keep = new Set(list.map(item => item.image));
      textures.forEach((entry, url) => {
        if (keep.has(url)) return;
        if (entry.texture) gl.deleteTexture(entry.texture);
        textures.delete(url);
      });
    };

    const measure = () => {
      const s = settings;
      const height = 0.6 * view.height * s.itemSize;
      const width = height * s.itemAspect;
      const scale = Math.min(1, (view.width * 0.82) / width);
      return { w: width * scale, h: height * scale, spacing: width * scale * (1 + s.gap) };
    };

    const arcOf = x => {
      const s = settings;
      if (!s.bend) return { y: 0, angle: 0 };
      const depth = (Math.abs(s.bend) * view.height) / WORLD_HEIGHT;
      const half = Math.max(view.width, view.height * 1.9) / 2;
      const radius = (half * half + depth * depth) / (2 * depth);
      const reach = Math.min(Math.abs(x), half, radius * 0.999);
      const arc = radius - Math.sqrt(radius * radius - reach * reach);
      const angle = Math.sign(x) * Math.asin(reach / radius);
      return s.bend > 0 ? { y: -arc, angle: -angle } : { y: arc, angle };
    };

    const captionSize = () => clamp(view.height * 0.045, 15, 22);

    const ensurePool = spacing => {
      const size = Math.ceil(view.width / Math.max(spacing, 1)) + 8;
      if (pool.length === size) return;
      labelLayer.replaceChildren();
      pool = Array.from({ length: size }, () => {
        const el = document.createElement('span');
        el.className = CLASSES.label;
        el.style.opacity = '0';
        labelLayer.appendChild(el);
        return { el, slot: null, font: '', text: '' };
      });
    };

    const layout = () => {
      const s = settings;
      const list = s.items;
      const count = list.length;
      const { w, h, spacing } = measure();
      state.spacing = spacing;
      const introEase = 1 - Math.pow(1 - state.intro, 3);
      const scroll = state.scroll + (1 - introEase) * spacing * 1.6;
      const margin = Math.max(20, Math.min(view.width, view.height) * 0.06);
      const baseLabel = h * 0.072 * fontScale(currentFont);
      const openFrame = item => {
        const aspect = textureFor(item.image).aspect || w / h;
        const titleSpace = item.text && s.showTitles ? captionSize() * 2.4 : 0;
        const captionSpace = titleSpace + (item.description ? 52 : 0);
        const width = Math.min(view.width - margin * 2, (view.height - margin * 2 - captionSpace) * aspect);
        return { width, height: width / aspect, y: captionSpace / 2, titleSpace };
      };
      const activeFrame = openFrame(list[wrap(state.active, count)]);
      const spread = Math.max(0, activeFrame.width / 2 - w / 2);
      const activeX = state.active * spacing - scroll;
      const first = Math.floor((scroll - view.width / 2 - spacing * 2) / spacing);
      const lastSlot = Math.ceil((scroll + view.width / 2 + spacing * 2) / spacing);
      const next = [];
      let lead = null;
      for (let slot = first; slot <= lastSlot; slot++) {
        const index = wrap(slot, count);
        const item = list[index];
        const entry = textureFor(item.image);
        const focus = ease(state.focus.get(slot) || 0);
        let x = slot * spacing - scroll;
        x += Math.sign(x - activeX) * state.open * (1 - focus) * spread;
        const arc = arcOf(x);
        const frame = focus > 0 ? openFrame(item) : activeFrame;
        const order = Math.abs(slot * spacing - state.scroll) / spacing;
        const shown = ease(clamp(state.intro * 2.2 - order * 0.22, 0, 1));
        const hover = state.hover.get(slot) || 0;
        const lift = 1 + hover * 0.04 * (1 - focus);
        const card = {
          slot,
          index,
          item,
          entry,
          x: mix(x, 0, focus),
          y: mix(arc.y, frame.y, focus) - (1 - shown) * h * 0.18,
          angle: arc.angle * (1 - focus),
          w: mix(w, frame.width, focus) * lift,
          h: mix(h, frame.height, focus) * lift,
          radius: s.borderRadius * Math.min(w, h),
          alpha: shown * mix(1, 0.12, state.open * (1 - focus)),
          dim: state.open * (1 - focus) * 0.4,
          gray: s.grayscale ? 1 - Math.max(hover, focus, slot === state.active ? state.ring : 0) : 0,
          focus,
          labelAlpha: mix(1 - state.open, 1, focus),
          labelSize: mix(baseLabel, captionSize(), focus),
          frame
        };
        if (!lead || focus > lead.focus) lead = card;
        next.push(card);
      }
      next.sort((a, b) => a.focus - b.focus || Math.abs(b.x) - Math.abs(a.x));
      cards = next;
      const frame = lead && lead.focus > 0 ? lead.frame : activeFrame;
      return { w, h, spacing, openH: frame.height, openY: frame.y, titleSpace: frame.titleSpace };
    };

    const draw = metrics => {
      const s = settings;
      const ratio = view.ratio;
      const speed = Math.min(Math.abs(state.velocity) / Math.max(metrics.spacing * 4, 1), 1);
      const wavePx = reduce ? 0 : s.wave * speed * view.height * 0.08 * ratio;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program.program);
      gl.bindVertexArray(vao);
      gl.uniform2f(u.uResolution, canvas.width, canvas.height);
      gl.uniform1f(u.uFocal, view.height * 1.207 * ratio);
      gl.uniform1f(u.uWaveTime, state.waveTime);
      gl.uniform1f(u.uFade, s.fadeEdges);
      gl.uniform3fv(u.uPlaceholder, parse(s.textColor));
      gl.uniform3fv(u.uRingColor, parse(s.textColor));
      gl.uniform1f(u.uRingWidth, 2 * ratio);
      gl.uniform1f(u.uRingGap, 5 * ratio);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(u.uTexture, 0);
      const count = SEGMENTS_X * SEGMENTS_Y * 6;
      const blur = Math.max(10, metrics.h * 0.09) * ratio;
      const place = card => {
        gl.uniform2f(u.uCenter, card.x * ratio, card.y * ratio);
        gl.uniform2f(u.uSize, card.w * ratio, card.h * ratio);
        gl.uniform1f(u.uAngle, card.angle);
        gl.uniform1f(u.uRadius, Math.min(card.radius, card.w / 2, card.h / 2) * ratio);
        gl.uniform1f(u.uWave, wavePx * (1 - card.focus));
        gl.uniform1f(u.uAlpha, card.alpha);
      };
      if (s.shadow > 0) {
        gl.uniform1f(u.uShadow, s.shadow);
        gl.uniform1f(u.uBlur, blur);
        gl.uniform2f(u.uShadowOffset, 0, -blur * 0.45);
        gl.uniform1f(u.uPad, blur * 1.6);
        gl.bindTexture(gl.TEXTURE_2D, blank);
        cards.forEach(card => {
          place(card);
          gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        });
      }
      gl.uniform1f(u.uShadow, 0);
      gl.uniform1f(u.uPad, 10 * ratio);
      cards.forEach(card => {
        place(card);
        const entry = card.entry;
        gl.bindTexture(gl.TEXTURE_2D, entry.texture || blank);
        gl.uniform1f(u.uImageAspect, entry.aspect);
        gl.uniform1f(u.uReady, entry.ready);
        gl.uniform1f(u.uGray, card.gray);
        gl.uniform1f(u.uDim, card.dim);
        gl.uniform1f(u.uRing, card.slot === state.active ? state.ring * (1 - card.focus) : 0);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      });
    };

    const placeLabels = metrics => {
      const s = settings;
      ensurePool(metrics.spacing);
      const used = new Set();
      const font = currentFont;
      const fade = value => {
        if (s.fadeEdges <= 0) return 1;
        const t = clamp(value / s.fadeEdges, 0, 1);
        return t * t * t * (t * (t * 6 - 15) + 10);
      };
      if (s.showTitles) {
        cards.forEach(card => {
          if (!card.item.text) return;
          const entry = pool[wrap(card.slot, pool.length)];
          used.add(entry);
          if (entry.slot !== card.slot || entry.text !== card.item.text) {
            entry.slot = card.slot;
            entry.text = card.item.text;
            entry.el.textContent = card.item.text;
          }
          if (entry.font !== font) {
            entry.font = font;
            entry.el.style.font = font;
          }
          const size = card.labelSize;
          const offset = card.h / 2 + size * mix(0.75, 0.55, card.focus);
          const x = card.x + Math.sin(card.angle) * offset;
          const y = card.y - Math.cos(card.angle) * offset;
          const cssX = view.width / 2 + x;
          const cssY = view.height / 2 - y;
          const edge = fade(cssX / view.width) * fade(1 - cssX / view.width);
          entry.el.style.fontSize = `${size}px`;
          entry.el.style.maxWidth = `${Math.round(mix(card.w * 1.05, Math.min(view.width * 0.85, 576), card.focus))}px`;
          entry.el.style.color = s.textColor;
          entry.el.style.transform = `translate(${cssX}px, ${cssY}px) translate(-50%, 0) rotate(${-card.angle}rad)`;
          entry.el.style.opacity = String(card.alpha * card.labelAlpha * mix(edge, 1, card.focus));
        });
      }
      pool.forEach(entry => {
        if (used.has(entry)) return;
        if (entry.el.style.opacity !== '0') entry.el.style.opacity = '0';
      });
      const top = view.height / 2 - (metrics.openY - metrics.openH / 2) + metrics.titleSpace + 4;
      caption.style.transform = `translate(-50%, ${top}px)`;
      caption.style.opacity = String(ease(clamp((state.open - 0.5) / 0.5, 0, 1)));
      caption.style.color = s.textColor;
      if (caption.dataset.font !== font) {
        caption.dataset.font = font;
        caption.style.font = font;
        caption.style.fontWeight = '400';
      }
      caption.style.fontSize = `${captionSize() * 0.8}px`;
    };

    const nearest = () => Math.round(state.target / Math.max(state.spacing, 1));

    const setSlot = (slot, announce = true) => {
      const s = settings;
      state.target = slot * state.spacing;
      if (slot !== state.active) {
        state.active = slot;
        const index = wrap(slot, s.items.length);
        if (announce) {
          activeIndex = index;
          syncAriaState();
        }
        s.onActiveChange?.(index);
      }
      wake();
    };

    const openSlot = slot => {
      setSlot(slot);
      state.openTarget = 1;
      isOpen = true;
      syncAriaState();
      wake();
    };

    const close = () => {
      state.openTarget = 0;
      isOpen = false;
      syncAriaState();
      wake();
    };

    closeBtn.addEventListener('click', close);

    const frame = now => {
      raf = 0;
      if (!alive) return;
      if (resizePending) {
        resizePending = false;
        applyResize();
      }
      if (!visible || document.hidden) return;
      const s = settings;
      const dt = last ? clamp((now - last) / 1000, 0.0005, 0.05) : 1 / 60;
      last = now;
      if (s.items !== lastItems) {
        lastItems = s.items;
        prune(s.items);
        s.items.forEach(item => textureFor(item.image));
        rebuildButtons();
      }
      const idle = now - state.lastInput > 1800;
      const auto =
        s.autoScroll &&
        !reduce &&
        !state.drag &&
        state.open < 0.01 &&
        state.hovered === null &&
        !state.keyboard &&
        idle;
      if (auto) state.target += s.autoScroll * state.spacing * 0.25 * dt;
      const follow = reduce
        ? 1
        : state.drag && state.drag.moved
          ? 1 - Math.exp(-dt * 22)
          : 1 - Math.pow(1 - s.scrollEase, dt * 60);
      const before = state.scroll;
      state.scroll += (state.target - state.scroll) * follow;
      if (Math.abs(state.target - state.scroll) < 0.05) state.scroll = state.target;
      const velocity = (state.scroll - before) / dt;
      state.velocity += (velocity - state.velocity) * (1 - Math.exp(-dt / 0.08));
      if (Math.abs(state.velocity) < 0.5) state.velocity = 0;
      state.waveTime += dt * 2.4;
      const openFollow = reduce ? 1 : 1 - Math.exp(-dt / 0.14);
      state.open += (state.openTarget - state.open) * openFollow;
      if (Math.abs(state.openTarget - state.open) < 0.001) state.open = state.openTarget;
      state.ring += ((state.keyboard ? 1 : 0) - state.ring) * (1 - Math.exp(-dt / 0.1));
      if (Math.abs((state.keyboard ? 1 : 0) - state.ring) < 0.002) state.ring = state.keyboard ? 1 : 0;
      if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO_SECONDS);
      let settling = false;
      state.hover.forEach((value, slot) => {
        const goal = slot === state.hovered ? 1 : 0;
        const next = value + (goal - value) * (1 - Math.exp(-dt / 0.12));
        if (Math.abs(goal - next) < 0.002) {
          if (goal === 0) state.hover.delete(slot);
          else state.hover.set(slot, 1);
        } else {
          state.hover.set(slot, next);
          settling = true;
        }
      });
      if (state.openTarget > 0 && !state.focus.has(state.active)) state.focus.set(state.active, 0);
      state.focus.forEach((value, slot) => {
        const goal = state.openTarget > 0 && slot === state.active ? 1 : 0;
        const next = reduce ? goal : value + (goal - value) * (1 - Math.exp(-dt / 0.16));
        if (Math.abs(goal - next) < 0.001) {
          if (goal === 0) state.focus.delete(slot);
          else state.focus.set(slot, 1);
        } else {
          state.focus.set(slot, next);
          settling = true;
        }
      });
      textures.forEach(entry => {
        if (!entry.loaded || entry.ready >= 1) return;
        entry.ready = reduce ? 1 : Math.min(1, entry.ready + dt / 0.45);
        settling = true;
      });
      const slot = auto ? Math.round(state.scroll / Math.max(state.spacing, 1)) : nearest();
      if (slot !== state.active && !state.drag) {
        state.active = slot;
        const index = wrap(slot, s.items.length);
        activeIndex = index;
        syncAriaState();
        s.onActiveChange?.(index);
      }
      const metrics = layout();
      draw(metrics);
      placeLabels(metrics);
      const moving =
        (s.autoScroll && !reduce) ||
        state.scroll !== state.target ||
        state.velocity !== 0 ||
        state.open !== state.openTarget ||
        state.intro < 1 ||
        (state.ring !== 0 && state.ring !== 1) ||
        settling;
      if (moving) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    function wake() {
      if (!raf && alive && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    let resizePending = false;
    const applyResize = () => {
      const s = settings;
      view.width = Math.max(1, container.clientWidth);
      view.height = Math.max(1, container.clientHeight);
      view.ratio = Math.min(s.dpr || window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(view.width * view.ratio));
      canvas.height = Math.max(1, Math.round(view.height * view.ratio));
      const before = state.spacing;
      const { spacing } = measure();
      if (before > 1 && spacing !== before) {
        state.scroll = (state.scroll / before) * spacing;
        state.target = (state.target / before) * spacing;
      }
      state.spacing = spacing;
    };

    const resize = () => {
      resizePending = true;
      wake();
    };

    const point = event => {
      const rect = container.getBoundingClientRect();
      return { x: event.clientX - rect.left - rect.width / 2, y: rect.height / 2 - (event.clientY - rect.top) };
    };

    const hit = ({ x, y }) => {
      for (let i = cards.length - 1; i >= 0; i--) {
        const card = cards[i];
        if (card.alpha < 0.05) continue;
        const dx = x - card.x;
        const dy = y - card.y;
        const c = Math.cos(-card.angle);
        const s = Math.sin(-card.angle);
        const lx = c * dx - s * dy;
        const ly = s * dx + c * dy;
        if (Math.abs(lx) <= card.w / 2 && Math.abs(ly) <= card.h / 2) return card;
      }
      return null;
    };

    const setPointer = card => {
      const slot = card ? card.slot : null;
      if (slot !== state.hovered) {
        state.hovered = slot;
        if (slot !== null && !state.hover.has(slot)) state.hover.set(slot, 0);
        wake();
      }
      if (card) container.setAttribute('data-pointer', '');
      else container.removeAttribute('data-pointer');
    };

    const snapNow = () => {
      const s = settings;
      if (!s.snap && state.open < 0.5) return;
      setSlot(nearest());
    };

    const dragScale = () => (settings.scrollSpeed * Math.max(state.spacing, 120)) / 58;

    const onPointerDown = event => {
      if (event.button !== 0 || event.target.closest('[data-gallery-close]')) return;
      const p = point(event);
      state.drag = {
        id: event.pointerId,
        x0: event.clientX,
        y0: event.clientY,
        start: state.target,
        moved: false,
        samples: [],
        p
      };
      state.lastInput = performance.now();
      wake();
    };

    const onPointerMove = event => {
      const drag = state.drag;
      if (drag && drag.id === event.pointerId) {
        const dx = event.clientX - drag.x0;
        const dy = event.clientY - drag.y0;
        if (!drag.moved && Math.hypot(dx, dy) > 6) {
          if (Math.abs(dy) > Math.abs(dx) && event.pointerType !== 'mouse') {
            state.drag = null;
            return;
          }
          drag.moved = true;
          container.setPointerCapture?.(event.pointerId);
          container.setAttribute('data-dragging', '');
          setPointer(null);
        }
        if (drag.moved) {
          state.target = drag.start - dx * dragScale();
          drag.samples.push({ x: event.clientX, t: performance.now() });
          if (drag.samples.length > 6) drag.samples.shift();
          state.lastInput = performance.now();
          wake();
        }
        return;
      }
      if (event.pointerType === 'mouse') setPointer(hit(point(event)));
    };

    const onPointerUp = event => {
      const drag = state.drag;
      if (!drag || drag.id !== event.pointerId) return;
      state.drag = null;
      container.removeAttribute('data-dragging');
      if (container.hasPointerCapture?.(event.pointerId)) container.releasePointerCapture(event.pointerId);
      if (drag.moved) {
        const samples = drag.samples;
        if (samples.length > 1) {
          const a = samples[0];
          const b = samples[samples.length - 1];
          const span = Math.max(b.t - a.t, 16);
          const speed = ((b.x - a.x) / span) * 1000;
          state.target -= speed * 0.18 * dragScale();
        }
        snapNow();
        return;
      }
      const card = hit(drag.p);
      const s = settings;
      if (!card) {
        if (state.open > 0.5) close();
        return;
      }
      s.onItemClick?.(card.item, card.index);
      if (!s.openOnClick) {
        setSlot(card.slot);
        return;
      }
      if (state.open > 0.5 && card.slot === state.active) close();
      else openSlot(card.slot);
    };

    const onPointerCancel = event => {
      if (state.drag && state.drag.id === event.pointerId) {
        state.drag = null;
        container.removeAttribute('data-dragging');
        snapNow();
      }
    };

    const onPointerLeave = () => {
      setPointer(null);
    };

    const onKeyDown = event => {
      const s = settings;
      const step = STEPS[event.key];
      state.lastInput = performance.now();
      if (step) {
        event.preventDefault();
        if (container.contains(document.activeElement) && document.activeElement !== container) state.keyboard = true;
        setSlot(nearest() + step);
        const index = wrap(state.active, s.items.length);
        if (container.contains(document.activeElement)) buttons[index]?.focus({ preventScroll: true });
        return;
      }
      if (event.key === 'Home' || event.key === 'End') {
        event.preventDefault();
        const base = nearest() - wrap(nearest(), s.items.length);
        setSlot(event.key === 'Home' ? base : base + s.items.length - 1);
        return;
      }
      if (event.key === 'Escape' && state.openTarget > 0) {
        event.preventDefault();
        close();
      }
    };

    const onFocusIn = event => {
      if (!event.target.closest('[data-gallery-list]')) return;
      state.keyboard = typing || event.target.matches(':focus-visible');
      wake();
    };

    const onAnyKey = event => {
      if (event.key === 'Tab' || event.key.startsWith('Arrow')) typing = true;
    };

    const onAnyPointer = () => {
      typing = false;
    };

    const onFocusOut = event => {
      if (container.contains(event.relatedTarget)) return;
      state.keyboard = false;
      wake();
    };

    let lastScrollY = window.scrollY;
    const onScroll = () => {
      const nextScrollY = window.scrollY;
      const scrollDelta = nextScrollY - lastScrollY;
      lastScrollY = nextScrollY;
      if (!visible || state.drag || state.open >= 0.5 || scrollDelta === 0) return;
      state.target += (scrollDelta * settings.scrollSpeed * Math.max(state.spacing, 120)) / 110;
      state.lastInput = performance.now();
      clearTimeout(snapTimer);
      snapTimer = setTimeout(snapNow, 140);
      wake();
    };

    const onVisibility = () => {
      last = 0;
      wake();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) {
        last = 0;
        wake();
      }
    });
    intersection.observe(container);
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerCancel);
    container.addEventListener('pointerleave', onPointerLeave);
    container.addEventListener('keydown', onKeyDown);
    container.addEventListener('focusin', onFocusIn);
    container.addEventListener('focusout', onFocusOut);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('keydown', onAnyKey, true);
    document.addEventListener('pointerdown', onAnyPointer, true);
    window.addEventListener('scroll', onScroll, { passive: true });

    lastItems = settings.items;
    lastItems.forEach(item => textureFor(item.image));
    rebuildButtons();
    resize();

    resolveFont(settings.font, settings.fontUrl).then(resolved => {
      if (!alive) return;
      currentFont = resolved;
      wake();
    });

    const slotFor = index => {
      const count = settings.items.length;
      const slot = nearest();
      const base = slot - wrap(slot, count) + index;
      return [base - count, base, base + count].reduce((best, value) =>
        Math.abs(value - slot) < Math.abs(best - slot) ? value : best
      );
    };

    return {
      wake,
      open: index => openSlot(slotFor(index)),
      focus: index => setSlot(slotFor(index), false),
      close,
      update(nextOptions = {}) {
        const fontChanged = nextOptions.font !== undefined || nextOptions.fontUrl !== undefined;
        settings = normalizeSettings(nextOptions, settings);
        container.style.color = settings.textColor;
        if (fontChanged) {
          currentFont = settings.font;
          resolveFont(settings.font, settings.fontUrl).then(resolved => {
            if (!alive) return;
            currentFont = resolved;
            wake();
          });
        }
        wake();
      },
      destroy() {
        alive = false;
        cancelAnimationFrame(raf);
        clearTimeout(snapTimer);
        resizeObserver.disconnect();
        intersection.disconnect();
        closeBtn.removeEventListener('click', close);
        container.removeEventListener('pointerdown', onPointerDown);
        container.removeEventListener('pointermove', onPointerMove);
        container.removeEventListener('pointerup', onPointerUp);
        container.removeEventListener('pointercancel', onPointerCancel);
        container.removeEventListener('pointerleave', onPointerLeave);
        container.removeEventListener('keydown', onKeyDown);
        container.removeEventListener('focusin', onFocusIn);
        container.removeEventListener('focusout', onFocusOut);
        document.removeEventListener('visibilitychange', onVisibility);
        document.removeEventListener('keydown', onAnyKey, true);
        document.removeEventListener('pointerdown', onAnyPointer, true);
        window.removeEventListener('scroll', onScroll);
        labelLayer.replaceChildren();
        textures.forEach(entry => entry.texture && gl.deleteTexture(entry.texture));
        gl.deleteTexture(blank);
        gl.deleteProgram(program.program);
        gl.deleteBuffer(vertexBuffer);
        gl.deleteBuffer(indexBuffer);
        gl.deleteVertexArray(vao);
        container.remove();
      }
    };
  }

  const INTEREST_ART = [
    {
      bgA: '#1d1024',
      bgB: '#3a1426',
      accent: '#ff4d4d',
      art: `<circle cx="256" cy="256" r="145" fill="none" stroke="#ff4d4d" stroke-width="14"/>
            <circle cx="256" cy="256" r="32" fill="#ffd9b8"/>
            <circle cx="256" cy="156" r="24" fill="#ff4d4d"/>
            <circle cx="342" cy="206" r="24" fill="#ff4d4d"/>
            <circle cx="342" cy="306" r="24" fill="#ff4d4d"/>
            <circle cx="256" cy="356" r="24" fill="#ff4d4d"/>
            <circle cx="170" cy="306" r="24" fill="#ff4d4d"/>
            <circle cx="170" cy="206" r="24" fill="#ff4d4d"/>
            <polygon points="236,228 296,256 236,284" fill="#1d1024"/>`
    },
    {
      bgA: '#10202b',
      bgB: '#1c3b45',
      accent: '#ffd166',
      art: `<g transform="rotate(-24 256 256)">
              <rect x="76" y="236" width="360" height="40" rx="20" fill="#ffd166"/>
              <circle cx="155" cy="256" r="9" fill="#10202b"/>
              <circle cx="220" cy="256" r="8" fill="#10202b"/>
              <circle cx="262" cy="256" r="8" fill="#10202b"/>
              <circle cx="304" cy="256" r="8" fill="#10202b"/>
              <circle cx="346" cy="256" r="8" fill="#10202b"/>
              <circle cx="386" cy="256" r="8" fill="#10202b"/>
            </g>
            <path d="M168 150 V106 L216 94 V138" stroke="#ffffff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="156" cy="154" r="14" fill="#ffffff"/>
            <circle cx="204" cy="142" r="14" fill="#ffffff"/>`
    },
    {
      bgA: '#2a1512',
      bgB: '#4a2118',
      accent: '#ff8c42',
      art: `<circle cx="256" cy="274" r="126" fill="#ffffff" fill-opacity="0.14" stroke="#ff8c42" stroke-width="12"/>
            <path d="M150 264 H362 C356 332 314 374 256 374 C198 374 156 332 150 264 Z" fill="#ff8c42"/>
            <path d="M210 212 C196 184 226 164 212 136 M256 206 C242 178 272 158 258 130 M302 212 C288 184 318 164 304 136" stroke="#ffd166" stroke-width="10" fill="none" stroke-linecap="round"/>`
    },
    {
      bgA: '#171728',
      bgB: '#2a2244',
      accent: '#7cc4ff',
      art: `<rect x="144" y="144" width="224" height="224" rx="22" fill="none" stroke="#7cc4ff" stroke-width="12"/>
            <path d="M256 144 V368 M144 256 H368" stroke="#7cc4ff" stroke-width="6" stroke-opacity="0.4"/>
            <path d="M212 324 H304 L296 292 C292 276 280 262 278 242 C296 236 310 220 306 202 C302 184 282 174 264 176 L244 166 L240 184 C218 192 204 214 206 236 C208 248 220 254 232 250 L246 244 C244 264 226 278 220 296 Z" fill="#ffd166"/>`
    },
    {
      bgA: '#121f24',
      bgB: '#1d3740',
      accent: '#5ce1e6',
      art: `<path d="M174 168 H338 L244 256 L338 344 H174" stroke="#5ce1e6" stroke-width="20" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="338" cy="168" r="14" fill="#ffd166"/>
            <circle cx="338" cy="344" r="14" fill="#ffd166"/>
            <circle cx="244" cy="256" r="14" fill="#ff5a36"/>`
    },
    {
      bgA: '#16241b',
      bgB: '#24402f',
      accent: '#ff9f43',
      art: `<circle cx="256" cy="256" r="134" fill="none" stroke="#ff9f43" stroke-width="12"/>
            <path d="M142 308 L218 206 L276 274 L322 222 L374 308 Z" fill="#ff9f43" fill-opacity="0.9"/>
            <circle cx="316" cy="176" r="24" fill="#ffd166"/>`
    }
  ];

  function buildInterestItems(section) {
    const cards = Array.from(section.querySelectorAll('.interest-card'));
    return cards.map((card, index) => {
      const title = card.querySelector('h3')?.textContent.trim() || `Interest ${index + 1}`;
      const description = card.querySelector('p')?.textContent.trim() || '';
      const art = INTEREST_ART[index % INTEREST_ART.length];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
        <defs>
          <radialGradient id="bg${index}" cx="35%" cy="30%" r="80%">
            <stop offset="0%" stop-color="${art.bgB}"/>
            <stop offset="100%" stop-color="${art.bgA}"/>
          </radialGradient>
        </defs>
        <rect width="512" height="512" fill="url(#bg${index})"/>
        <circle cx="256" cy="256" r="200" fill="${art.accent}" fill-opacity="0.08"/>
        ${art.art}
      </svg>`;

      const customImages = [
        [/flute/i, 'assets/Flute.jpg'],
        [/math/i, 'assets/Mathematics.jpg'],
        [/kabaddi|chess/i, 'assets/KabaddiChess.jpg'],
        [/food/i, 'assets/Foodie.jpg'],
        [/movie/i, 'assets/Movies.jpg'],
        [/travel/i, 'assets/Travel.jpg']
      ];
      const matched = customImages.find(([pattern]) => pattern.test(title));
      const image = matched
        ? matched[1]
        : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

      return {
        image,
        text: title,
        description,
        alt: title
      };
    });
  }

  function mountInterestsCircularGallery() {
    const interestsSection = document.getElementById('interests');
    if (!interestsSection || interestsSection.querySelector('.circular-gallery')) return;

    const items = buildInterestItems(interestsSection);
    if (!items.length) return;

    const wrap = document.createElement('div');
    wrap.className = 'interests-gallery-wrap reveal-item active';
    interestsSection.appendChild(wrap);

    const getThemeColor = () => (document.body.classList.contains('dark-mode') ? '#ff2626' : '#d98c00');

    const instance = createCircularGallery(wrap, {
      items,
      bend: 2,
      textColor: getThemeColor(),
      borderRadius: 0.5,
      font: 'bold 26px Space Grotesk',
      scrollEase: 0.05,
      onItemClick: (item, index) => console.log(item.text, index),
      itemSize: 0.62,
      itemAspect: 1,
      gap: 0.14,
      wave: 0.6,
      shadow: 0.2,
      scrollSpeed: 1
    });

    if (!instance) {
      wrap.remove();
      return;
    }

    const themeObserver = new MutationObserver(() => {
      instance.update({ textColor: getThemeColor() });
    });
    themeObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['class']
    });

    window.CircularGallery = { create: createCircularGallery, instance };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountInterestsCircularGallery);
  } else {
    mountInterestsCircularGallery();
  }
})();
