// SketchBrand scroll motion: reveals, split headings, pinned story, marquee,
// parallax reels, scrubbed final headline, magnetic buttons.
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  // ---- split headings into masked words -------------------------------
  function splitWords(root) {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.append(' '); return; }
            const w = document.createElement('span');
            w.className = 'word';
            const inner = document.createElement('span');
            inner.textContent = part;
            inner.style.setProperty('--i', i++);
            w.append(inner);
            frag.append(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && !n.matches('.sticker')) walk(n);
      });
    };
    walk(root);
  }
  $$('[data-split]').forEach(splitWords);

  // scrubbed final headline: one span per word
  const scrub = $('[data-scrub]');
  if (scrub) {
    scrub.innerHTML = scrub.textContent.trim().split(/\s+/)
      .map((w) => `<span class="w">${w}</span>`).join(' ');
  }

  // table rows stagger index
  $$('[data-table] .tr').forEach((r, i) => r.style.setProperty('--i', i));

  // ---- text scramble for placeholder stats ------------------------------
  const GLYPHS = '0123456789%+X#';
  function scramble(el) {
    if (reduced || el.dataset.done) return;
    el.dataset.done = '1';
    const final = el.textContent;
    const start = performance.now();
    const dur = 900;
    const tick = (now) => {
      const p = clamp((now - start) / dur);
      const keep = Math.floor(p * final.length);
      el.textContent = final.split('').map((ch, k) =>
        k < keep || ch === ' ' || ch === '[' || ch === ']' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]
      ).join('');
      if (p < 1) requestAnimationFrame(tick); else el.textContent = final;
    };
    requestAnimationFrame(tick);
  }

  // ---- reveal on enter ----------------------------------------------------
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target;
      el.classList.add('is-in');
      $$('[data-scramble]', el).forEach(scramble);
      if (el.matches('[data-scramble]')) scramble(el);
      io.unobserve(el);
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  $$('[data-reveal], [data-split], [data-sticker], [data-table], .statchip [data-scramble]').forEach((el) => io.observe(el));

  // hero comes in on load
  requestAnimationFrame(() => {
    $$('.hero [data-reveal], .hero [data-split], .hero [data-sticker]').forEach((el) => el.classList.add('is-in'));
  });

  // ---- nav hide/show + progress bar --------------------------------------
  const nav = $('[data-nav]');
  const bar = $('.progress span');
  let lastY = scrollY;

  // ---- marquee (speed reacts to scroll velocity) --------------------------
  const track = $('[data-marquee] .marquee__track');
  if (track) track.innerHTML += track.innerHTML; // duplicate for seamless loop
  let mx = 0, velocity = 0;

  // ---- story steps -------------------------------------------------------
  const story = $('[data-story]');
  const steps = $$('[data-step]');
  const storyBar = $('[data-story-bar]');
  const stepIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('is-done'); });
  }, { threshold: 0.6 });

  let storyPinned = true;
  function checkPin() {
    if (!story) return;
    storyPinned = getComputedStyle($('.story__pin')).position === 'sticky';
    if (!storyPinned) {
      steps.forEach((s) => { s.classList.remove('is-active'); stepIO.observe(s); });
      storyBar.parentElement.style.setProperty('--sp', 1);
    }
  }
  checkPin();
  addEventListener('resize', checkPin);

  function updateStory() {
    if (!story) return;
    if (!storyPinned) return;
    const r = story.getBoundingClientRect();
    const total = r.height - innerHeight;
    const p = clamp(-r.top / total);
    storyBar.parentElement.style.setProperty('--sp', p);
    const active = p < 0.02 ? -1 : Math.min(steps.length - 1, Math.floor(p * steps.length));
    steps.forEach((s, i) => {
      s.classList.toggle('is-active', i === active);
      s.classList.toggle('is-done', i <= active);
    });
  }

  // ---- hero reels fan out on scroll ---------------------------------------
  const hero = $('[data-hero]');
  const reels = $$('[data-reel]');
  let tiltX = 0, tiltY = 0, tX = 0, tY = 0;
  hero?.addEventListener('pointermove', (e) => {
    tX = (e.clientX / innerWidth - 0.5) * 2;
    tY = (e.clientY / innerHeight - 0.5) * 2;
  });
  hero?.addEventListener('pointerleave', () => { tX = tY = 0; });

  function updateHero() {
    if (!hero) return;
    const r = hero.getBoundingClientRect();
    const p = clamp(-r.top / (r.height * 0.7));
    tiltX += (tX - tiltX) * 0.08;
    tiltY += (tY - tiltY) * 0.08;
    reels.forEach((el) => {
      const side = Number(el.dataset.reel);
      // entrance from below on load + spread with scroll
      const rot = side * (4 + p * 10) + tiltX * 3;
      const x = side * p * 60;
      const y = -p * (side === 0 ? 90 : 30);
      el.style.transform =
        `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg) rotateX(${-tiltY * 5}deg) rotateY(${tiltX * 6}deg)`;
    });
  }

  // ---- parallax wall -----------------------------------------------------
  const para = $$('[data-parallax]');
  function updateParallax() {
    const k = innerWidth < 960 ? 0 : 1;
    para.forEach((el) => {
      const r = el.getBoundingClientRect();
      const c = r.top + r.height / 2 - innerHeight / 2;
      el.style.transform = `translate3d(0, ${(-c * k * Number(el.dataset.parallax)).toFixed(1)}px, 0)`;
    });
  }

  // ---- scrubbed final headline -------------------------------------------
  const words = scrub ? $$('.w', scrub) : [];
  function updateScrub() {
    if (!scrub) return;
    const r = scrub.getBoundingClientRect();
    const p = clamp((innerHeight * 0.85 - r.top) / (innerHeight * 0.55));
    const on = Math.round(p * words.length);
    words.forEach((w, i) => w.classList.toggle('on', i < on));
  }

  // ---- main loop ---------------------------------------------------------
  let prevT = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - prevT) / 1000);
    prevT = now;
    const y = scrollY;
    const dy = y - lastY;
    lastY = y;

    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? y / max : 0);
    nav.classList.toggle('is-scrolled', y > 10);
    if (Math.abs(dy) > 4) nav.classList.toggle('is-hidden', dy > 0 && y > 400);

    velocity += (dy / Math.max(dt, 0.001) - velocity) * 0.1;
    if (track) {
      const half = track.scrollWidth / 2;
      mx -= (60 + Math.min(900, Math.abs(velocity)) * 0.6) * dt * (velocity < -30 ? -1 : 1);
      if (mx <= -half) mx += half;
      if (mx > 0) mx -= half;
      track.style.transform = `translate3d(${mx}px,0,0)`;
    }

    updateHero();
    updateStory();
    updateParallax();
    updateScrub();
    requestAnimationFrame(loop);
  }

  if (reduced) {
    $$('[data-reveal], [data-split], [data-sticker], [data-table]').forEach((el) => el.classList.add('is-in'));
    $$('.step').forEach((s) => s.classList.add('is-done'));
    words.forEach((w) => w.classList.add('on'));
    addEventListener('scroll', () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.setProperty('--p', scrollY / max);
    }, { passive: true });
  } else {
    requestAnimationFrame(loop);

    // magnetic buttons
    $$('[data-magnetic]').forEach((btn) => {
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        btn.style.setProperty('--mx', `${((e.clientX - r.left) / r.width - 0.5) * 12}px`);
        btn.style.setProperty('--my', `${((e.clientY - r.top) / r.height - 0.5) * 10}px`);
      });
      btn.addEventListener('pointerleave', () => {
        btn.style.setProperty('--mx', '0px');
        btn.style.setProperty('--my', '0px');
      });
    });
  }
})();
