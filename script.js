/* Veronica Tattoo — site scripts */
(function () {
  'use strict';

  /* ---------- Footer year ---------- */
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- Header state on scroll ---------- */
  var header = document.getElementById('siteHeader');
  if (header) {
    var onScroll = function () {
      header.classList.toggle('is-scrolled', window.scrollY > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ---------- Scroll reveal ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('.reveal'));
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (revealEls.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      revealEls.forEach(function (el) { el.classList.add('is-visible'); });
    } else {
      var revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry, i) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          var delay = (Array.prototype.indexOf.call(el.parentNode.children, el) % 8) * 55;
          el.style.transitionDelay = delay + 'ms';
          el.classList.add('is-visible');
          revealObserver.unobserve(el);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
      revealEls.forEach(function (el) { revealObserver.observe(el); });
    }
  }

  /* ---------- Gallery lightbox ---------- */
  var lightbox = document.getElementById('lightbox');
  var lbImg = document.getElementById('lightboxImg');
  var lbCap = document.getElementById('lightboxCap');
  var lbCount = document.getElementById('lightboxCount');
  var galleryButtons = Array.prototype.slice.call(document.querySelectorAll('.gallery__btn'));

  if (lightbox && lbImg && lbCap && lbCount && galleryButtons.length) {
    var items = galleryButtons.map(function (btn) {
      var img = btn.querySelector('img');
      var cap = btn.querySelector('.gallery__cap');
      return {
        src: img ? img.getAttribute('src') : '',
        alt: img ? img.getAttribute('alt') : '',
        cap: cap ? cap.textContent.trim() : ''
      };
    });
    var current = 0;
    var lastFocus = null;

    var show = function (index) {
      current = (index + items.length) % items.length;
      var item = items[current];
      lbImg.src = item.src;
      lbImg.alt = item.alt;
      lbCap.textContent = item.cap;
      lbCount.textContent = ('0' + (current + 1)).slice(-2) + ' / ' + ('0' + items.length).slice(-2);
    };

    var openLightbox = function (index) {
      lastFocus = document.activeElement;
      show(index);
      lightbox.hidden = false;
      document.body.style.overflow = 'hidden';
      var closeBtn = lightbox.querySelector('.lightbox__close');
      if (closeBtn) closeBtn.focus();
    };

    var closeLightbox = function () {
      lightbox.hidden = true;
      document.body.style.overflow = '';
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    };

    galleryButtons.forEach(function (btn, i) {
      btn.addEventListener('click', function () { openLightbox(i); });
    });

    lightbox.addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { closeLightbox(); return; }
      if (e.target.closest('[data-prev]')) { show(current - 1); return; }
      if (e.target.closest('[data-next]')) { show(current + 1); }
    });

    document.addEventListener('keydown', function (e) {
      if (lightbox.hidden) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') show(current - 1);
      else if (e.key === 'ArrowRight') show(current + 1);
      else if (e.key === 'Tab') {
        var focusables = lightbox.querySelectorAll('button');
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    /* swipe on touch screens */
    var touchX = null;
    lightbox.addEventListener('touchstart', function (e) {
      touchX = e.changedTouches[0].clientX;
    }, { passive: true });
    lightbox.addEventListener('touchend', function (e) {
      if (touchX === null) return;
      var dx = e.changedTouches[0].clientX - touchX;
      touchX = null;
      if (Math.abs(dx) < 50) return;
      show(dx < 0 ? current + 1 : current - 1);
    }, { passive: true });
  }

  /* ---------- Booking form ---------- */
  var form = document.getElementById('bookingForm');
  var status = document.getElementById('bookingStatus');

  if (form && status) {
    form.addEventListener('input', function () {
      if (status.classList.contains('is-error') && form.checkValidity()) {
        status.classList.remove('is-error');
        status.textContent = '';
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();

      if (!form.checkValidity()) {
        status.classList.add('is-error');
        status.textContent = 'Please fill in the fields marked with * before sending.';
        form.reportValidity();
        return;
      }

      var data = new FormData(form);
      var get = function (key) {
        var v = data.get(key);
        return v === null ? '' : String(v).trim();
      };

      var lines = [
        'Name: ' + get('name'),
        'Email: ' + get('email'),
        'Phone / Instagram: ' + (get('phone') || '—'),
        'Style: ' + get('style'),
        'Placement: ' + get('placement'),
        'Approximate size: ' + (get('size') || '—'),
        'Preferred date: ' + (get('date') || '—'),
        'Budget: ' + (get('budget') || '—'),
        '',
        'Idea:',
        get('idea')
      ];

      var subject = 'Tattoo booking request — ' + get('name');
      var mailto = 'mailto:hello@veronicatattoo.com'
        + '?subject=' + encodeURIComponent(subject)
        + '&body=' + encodeURIComponent(lines.join('\n'));

      status.classList.remove('is-error');
      status.textContent = 'Thank you, ' + get('name') + '. Your email app will open with the request ready to send. If nothing opens, write to hello@veronicatattoo.com.';
      window.location.href = mailto;
    });
  }
})();

const setGlow=()=>{const g=Math.max(0,1-window.scrollY/320);document.documentElement.style.setProperty('--glow',g)};
addEventListener('scroll',setGlow,{passive:true});setGlow();

const sb=document.getElementById('songBtn'),so=document.getElementById('song');sb.onclick=()=>{if(so.paused){so.volume=0;so.play();sb.textContent='❚❚';let v=0;const f=setInterval(()=>{v=Math.min(1,v+.05);so.volume=v;if(v>=1)clearInterval(f)},100)}else{so.pause();sb.textContent='♪'}};so.ontimeupdate=()=>{if(so.duration&&so.duration-so.currentTime<2)so.volume=Math.max(0,(so.duration-so.currentTime)/2)};

document.addEventListener('click',e=>{if(e.target!==sb&&so.paused&&!so.dataset.off){so.volume=0;so.play();sb.textContent='❚❚';let v=0;const f=setInterval(()=>{v=Math.min(1,v+.05);so.volume=v;if(v>=1)clearInterval(f)},100)}},{once:true});sb.addEventListener('click',()=>{so.dataset.off=so.paused?'':'1'});
