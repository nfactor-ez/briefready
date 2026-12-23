const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!reducedMotion && 'IntersectionObserver' in window) {
  const revealGroups = [
    ['.hero-copy h1', '.hero-copy > p', '.hero-actions'],
    ['.process-heading', '.process-grid article'],
    ['.workspace-heading', '.request-panel', '.empty-state'],
  ];

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.12, rootMargin: '0px 0px -24px 0px' });

  for (const group of revealGroups) {
    let index = 0;
    for (const selector of group) {
      for (const node of document.querySelectorAll(selector)) {
        node.classList.add('reveal-on-scroll');
        node.style.setProperty('--reveal-delay', `${Math.min(index * 85, 280)}ms`);
        observer.observe(node);
        index++;
      }
    }
  }
  document.documentElement.classList.add('motion-enabled');
}

if (!reducedMotion && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  const cursor = document.createElement('div');
  cursor.className = 'site-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<span class="site-cursor-ring"></span><span class="site-cursor-dot"></span>';
  document.body.append(cursor);
  document.body.classList.add('has-custom-cursor');

  const ring = cursor.querySelector('.site-cursor-ring');
  const dot = cursor.querySelector('.site-cursor-dot');
  let x = -100;
  let y = -100;
  let ringX = -100;
  let ringY = -100;
  let frame = 0;

  const animateRing = () => {
    ringX += (x - ringX) * 0.22;
    ringY += (y - ringY) * 0.22;
    ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%)`;
    if (Math.abs(x - ringX) + Math.abs(y - ringY) > 0.3) frame = requestAnimationFrame(animateRing);
    else frame = 0;
  };

  document.addEventListener('pointermove', event => {
    x = event.clientX;
    y = event.clientY;
    dot.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    cursor.classList.add('is-visible');
    const target = event.target instanceof Element ? event.target : null;
    cursor.classList.toggle('is-interactive', Boolean(target?.closest('a, button, label')));
    cursor.classList.toggle('is-hidden', Boolean(target?.closest('textarea, input, [contenteditable]')));
    if (!frame) frame = requestAnimationFrame(animateRing);
  }, { passive: true });

  document.addEventListener('pointerdown', () => cursor.classList.add('is-pressed'));
  document.addEventListener('pointerup', () => cursor.classList.remove('is-pressed'));
  document.addEventListener('pointerout', event => {
    if (!event.relatedTarget) cursor.classList.remove('is-visible');
  });
}
