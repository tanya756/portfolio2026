/* ==========================================================================
   Experience timeline
   - entrance: the line draws, then the cards fade in one by one
   - desktop: the mouse wheel scrolls the row sideways; at either end the
     page scrolls on as usual
   - mobile (≤767px): vertical list, each card appears as it scrolls in
   ========================================================================== */
(() => {
  'use strict';

  const timeline = document.querySelector('.timeline');
  const track = timeline && timeline.querySelector('.timeline-track');
  const items = track ? [...track.querySelectorAll('.timeline-item')] : [];
  if (!items.length) return;

  const mqMobile = matchMedia('(max-width: 767px)');
  const reduced = document.documentElement.classList.contains('reduce-motion'); // set in <head>

  const showAll = () => {
    timeline.classList.add('is-visible');
    items.forEach((item) => item.classList.add('show'));
  };

  if (reduced || !('IntersectionObserver' in window)) {
    showAll();
  } else {
    /* line first, then the cards (desktop) */
    const timelineIO = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      timelineIO.disconnect();
      timeline.classList.add('is-visible');
      if (mqMobile.matches) return; // mobile: cards are revealed one by one below
      items.forEach((item, i) => setTimeout(() => item.classList.add('show'), 800 + i * 200));
    }, { threshold: 0.2 });
    timelineIO.observe(timeline);

    /* mobile: each card shows once its top passes 85% of the viewport */
    const itemIO = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting || !mqMobile.matches) return;
        e.target.classList.add('show');
        itemIO.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -15% 0px' });
    items.forEach((item) => itemIO.observe(item));
  }

  /* desktop: wheel → horizontal scroll inside the row */
  const SPEED = 1.5;
  timeline.addEventListener('wheel', (e) => {
    if (mqMobile.matches || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const r = track.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return;
    const max = track.scrollWidth - track.clientWidth;
    if (max <= 0) return;
    const atStart = track.scrollLeft <= 0;
    const atEnd = track.scrollLeft >= max - 1;
    if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return; // let the page scroll on
    e.preventDefault();
    track.scrollLeft += e.deltaY * SPEED;
  }, { passive: false });

  /* back to the first card when the layout changes */
  let rT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => { if (!mqMobile.matches) track.scrollLeft = 0; }, 200);
  });
})();
