/* ==========================================================================
   Page-level behaviour after the hero
   - header turns solid once the hero has scrolled past
   - looping animations (marquee, carousel, wall) pause while off-screen
   - carousel and wall images are requested only when their section is near
   ========================================================================== */
(() => {
  'use strict';

  /* ---------- header: solid on the dark page ---------- */
  const header = document.querySelector('.site-header');
  const track = document.querySelector('.track');
  if (header && track) {
    // the solid header is --header-h tall (base.css): switch once the hero's end passes under it
    const solidH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 64;
    let queued = false;
    const update = () => {
      queued = false;
      header.classList.toggle('is-solid', track.getBoundingClientRect().bottom <= solidH() + 1);
    };
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    update();
  }

  /* ---------- carousel + wall images: fetched once their section is near ----------
     The carousel images are CSS backgrounds (home.css: .carousel:not(.is-near)).
     The wall tiles slide in sideways from a clipped box, where native lazy
     loading would only start once a tile is already on screen. */
  const nearSections = document.querySelectorAll('.carousel, .wall');
  const markNear = (el) => {
    el.classList.add('is-near');
    el.querySelectorAll('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
  };

  if (!('IntersectionObserver' in window)) {
    nearSections.forEach(markNear);
    return;
  }

  /* ---------- pause loops that are out of view ---------- */
  const loops = document.querySelectorAll('.marquee-text, .carousel, .wall');
  const pauseIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => e.target.classList.toggle('is-paused', !e.isIntersecting));
  });
  loops.forEach((el) => pauseIO.observe(el));

  const nearIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      markNear(e.target);
      nearIO.unobserve(e.target);
    });
  }, { rootMargin: '800px 0px' });
  nearSections.forEach((el) => nearIO.observe(el));
})();
