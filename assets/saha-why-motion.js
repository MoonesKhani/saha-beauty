(() => {
  function mountWhyMotion(section) {
    const grid = section.querySelector('.why-motion-grid');
    const cards = [...grid.querySelectorAll('.why-card')];
    const toggle = section.querySelector('.why-motion-toggle');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hover = window.matchMedia('(hover: hover)');
    let visible = false;
    let paused = false;
    let selected = null;
    let previous;
    let copyTimer;

    function nextLine(card) {
      const lines = [...card.querySelectorAll('.why-line')];
      const current = Number(card.dataset.step || 0);
      const next = (current + 1) % lines.length;
      lines[current].setAttribute('data-inactive', '');
      lines[next].removeAttribute('data-inactive');
      card.dataset.step = String(next);
      if (!reduced.matches) {
        const glints = card.querySelector('.why-glints');
        glints.getAnimations().forEach(animation => animation.cancel());
        glints.animate([
          { opacity: 0, transform: 'translate(8px, 5px) scale(.56)' },
          { opacity: .94, offset: .35 },
          { opacity: 0, transform: 'translate(-9px, -9px) scale(1.14)' },
        ], { duration: 700, easing: 'ease-out' });
        lines[next].animate([{ opacity: 0, translate: '0 7px' }, { opacity: 1, translate: '0 0' }], {
          duration: 420,
          easing: 'ease-out',
        });
      }
    }

    function canPlay() {
      return visible && !paused && !reduced.matches && !document.hidden &&
        document.documentElement.dataset.sahaMotion !== 'paused';
    }

    function scheduleCopy() {
      window.clearTimeout(copyTimer);
      if (!canPlay()) return;
      copyTimer = window.setTimeout(() => {
        const choices = cards.filter(item => item !== previous && item !== selected);
        const card = choices[Math.floor(Math.random() * choices.length)];
        previous = card;
        if (card !== selected && !card.matches(':focus-visible') &&
            !(hover.matches && card.matches(':hover'))) {
          nextLine(card);
          card.animate([{translate:'0 0'}, {translate:'0 -5px'}, {translate:'0 0'}],
            {duration:1250, easing:'ease-in-out'});
        }
        scheduleCopy();
      }, 1900 + Math.random() * 3400);
    }

    function sync() {
      scheduleCopy();
    }

    for (const card of cards) {
      const plus = card.parentElement.querySelector('.why-plus');
      const articles = section.querySelector('.why-articles');
      plus.onclick = () => {
        articles.querySelector('h3').textContent = plus.getAttribute('aria-label');
        articles.showModal();
      };
      card.addEventListener('click', () => {
        scheduleCopy();
        if (selected && selected !== card) selected.setAttribute('aria-pressed', 'false');
        selected = selected === card ? null : card;
        card.setAttribute('aria-pressed', String(selected === card));
        nextLine(card);
      });
    }
    toggle.addEventListener('click', () => {
      paused = !paused;
      toggle.textContent = paused ? 'ادامهٔ حرکت' : 'توقف حرکت';
      if (selected) selected.setAttribute('aria-pressed', 'false');
      selected = null;
      sync();
    });
    function syncMotionPreference() {
      toggle.hidden = reduced.matches;
      sync();
    }
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    reduced.addEventListener('change', syncMotionPreference, options);
    document.addEventListener('visibilitychange', sync, options);
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }, { threshold: .35 });
    const motion = new MutationObserver(sync);
    motion.observe(document.documentElement, { attributeFilter: ['data-saha-motion'] });
    intersection.observe(grid);
    syncMotionPreference();
    return () => {
      lifetime.abort();
      intersection.disconnect();
      motion.disconnect();
      window.clearTimeout(copyTimer);
    };
  }

  let mounted;
  let unmount;
  function attach() {
    const section = [...document.querySelectorAll('#why .why-motion')]
      .find(candidate => candidate.getClientRects().length);
    if (section === mounted) return;
    unmount?.();
    mounted = section;
    unmount = section ? mountWhyMotion(section) : null;
  }
  new MutationObserver(attach).observe(document.body, { childList: true, subtree: true });
  attach();
})();
