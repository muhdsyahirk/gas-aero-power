/* Gas & Aero Power: site behaviour
   - mobile menu
   - highlights the current page or section in the menu
   - EN / 中文 switch (remembers the choice)
   - blocks fading in as they scroll into view, and the counting Results figures
   - picture viewer for the photo sets on the Services page
   - contact form: validation and sending through Web3Forms
     (settings live on the <form> tag at the bottom of every page)
   - 3D turbine loader (bottom of this file) */
(() => {
  'use strict';

  const zh = document.documentElement.lang.toLowerCase().startsWith('zh');
  const openedAt = Date.now();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window);

  /* ---------- Footer year ---------- */
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ---------- Header shadow once the page scrolls ---------- */
  const header = document.getElementById('header');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------- Mobile menu ---------- */
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');

  const setMenu = open => {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  };
  toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('click', e => {
    if (nav.classList.contains('is-open') && !e.target.closest('.site-header')) setMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); toggle.focus(); }
  });
  window.matchMedia('(min-width: 921px)').addEventListener('change', e => { if (e.matches) setMenu(false); });

  /* ---------- Pages opened straight from a folder (file://) ----------
     A link to a folder ("./", "zh/") would show a file list there, so point it at the page itself. */
  if (location.protocol === 'file:') {
    document.querySelectorAll('a[href]').forEach(a => {
      if (a.protocol === 'file:' && a.pathname.endsWith('/')) a.pathname += 'index.html';
    });
  }

  /* ---------- Current page and section in the menu ----------
     The page's own link is marked in the HTML (aria-current="page"). Menu links
     to a section of this page (Products on Services, Projects on Home) take over
     while that section is on screen. */
  const pagePath = u => u.pathname.replace(/index\.html$/, '');
  const pageLink = nav.querySelector('a[aria-current="page"]');
  const spots = [];
  for (const a of nav.querySelectorAll('a[href*="#"]:not(.btn)')) {
    const id = a.hash.slice(1);
    if (!id || pagePath(a) !== pagePath(location)) continue;
    const targets = document.querySelectorAll(`#${CSS.escape(id)}, [data-nav="${id}"]`);
    if (targets.length) spots.push({ a, targets: [...targets] });
  }
  let currentSection = '';
  if ('IntersectionObserver' in window) {
    const inView = new Set();
    const spy = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          inView.add(entry.target);
          if (entry.target.id) currentSection = entry.target.id;
        } else {
          inView.delete(entry.target);
        }
      }
      const hit = spots.find(s => s.targets.some(t => inView.has(t)));
      for (const s of spots) {
        if (s === hit) s.a.setAttribute('aria-current', 'true');
        else s.a.removeAttribute('aria-current');
      }
      if (pageLink) {
        if (hit) pageLink.removeAttribute('aria-current');
        else pageLink.setAttribute('aria-current', 'page');
      }
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('main > section').forEach(s => spy.observe(s));
  }

  /* ---------- Language switch ----------
     Remembers the choice (the <head> script reads it) and opens the same page
     in the other language, at the same section. */
  document.querySelectorAll('.lang-switch a[data-lang]').forEach(a => {
    a.addEventListener('click', () => {
      try { localStorage.setItem('gap-lang', a.dataset.lang); } catch (err) { /* private mode */ }
      if (currentSection && window.scrollY > 200) a.hash = currentSection;
    });
  });

  /* ---------- Fade in on scroll ----------
     Each block of a section (its heading, a grid column, a case, a picture set)
     fades up a little the first time it scrolls into view. Only blocks below
     the first screen are hidden, so nothing visible on arrival blinks. Skipped
     for visitors who ask for reduced motion; without scripts everything shows. */
  if (!calm) {
    const blocks = [...document.querySelectorAll(
      'main > section:not(.hero, .page-head) .wrap > *, .products-art > figure, .products-copy'
    )].filter(el => el.getBoundingClientRect().top > innerHeight);
    const shown = new IntersectionObserver(entries => {
      let n = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        shown.unobserve(el);
        el.style.transitionDelay = `${Math.min(n++, 3) * 90}ms`; // blocks arriving together follow one another
        el.classList.add('is-in');
        const done = e => {
          if (e.target !== el) return; // a button inside finishing its own hover effect
          el.removeEventListener('transitionend', done);
          el.classList.remove('reveal', 'is-in');
          el.style.removeProperty('transition-delay');
        };
        el.addEventListener('transitionend', done);
      }
    }, { rootMargin: '0px 0px -8% 0px' });
    for (const el of blocks) { el.classList.add('reveal'); shown.observe(el); }
  }

  /* ---------- Counting figures ----------
     Numbers marked data-count (the Results row on Home) count up from zero the
     first time they come into view. Screen readers get the final figure only. */
  const counters = calm ? [] : [...document.querySelectorAll('[data-count]')];
  if (counters.length) {
    const ease = t => 1 - (1 - t) ** 4;
    const run = el => {
      const { from, to, format } = el.counter;
      const start = performance.now();
      const step = now => {
        const t = Math.min(1, (now - start) / 1600);
        el.counter.shown.textContent = format(from + (to - from) * ease(t));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const counted = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        counted.unobserve(entry.target);
        run(entry.target);
      }
    }, { rootMargin: '0px 0px -12% 0px' });
    for (const el of counters) {
      const text = el.textContent.trim();
      const m = text.match(/\d[\d,]*(\.\d+)?/);
      if (!m) continue;
      const decimals = m[1] ? m[1].length - 1 : 0;
      const number = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: m[0].includes(','),
      });
      const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
      const shown = document.createElement('span');
      shown.setAttribute('aria-hidden', 'true');
      const real = document.createElement('span');
      real.className = 'sr-only';
      real.textContent = text;
      el.replaceChildren(shown, real);
      el.counter = { shown, from: 0, to: parseFloat(m[0].replace(/,/g, '')), format: v => before + number.format(v) + after };
      shown.textContent = el.counter.format(0);
      counted.observe(el);
    }
  }

  /* ---------- Picture viewer ----------
     Pictures in a set (a[data-lightbox]) open full size over the page, with
     arrows to step through the set. Without scripts the link opens the image. */
  const shots = [...document.querySelectorAll('a[data-lightbox]')];
  if (shots.length && typeof HTMLDialogElement === 'function') {
    const V = zh
      ? { close: '关闭', prev: '上一张', next: '下一张', count: (i, n) => `${i} / ${n}` }
      : { close: 'Close', prev: 'Previous picture', next: 'Next picture', count: (i, n) => `${i} of ${n}` };
    const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    const box = document.createElement('dialog');
    box.className = 'lightbox';
    box.innerHTML = `
      <button type="button" class="lightbox-btn lightbox-close" aria-label="${V.close}">${icon('M6 6l12 12M18 6L6 18')}</button>
      <figure class="lightbox-figure">
        <img alt="">
        <figcaption><span class="lightbox-caption"></span><span class="lightbox-count"></span></figcaption>
      </figure>
      <button type="button" class="lightbox-btn lightbox-prev" aria-label="${V.prev}">${icon('M15 5l-7 7 7 7')}</button>
      <button type="button" class="lightbox-btn lightbox-next" aria-label="${V.next}">${icon('M9 5l7 7-7 7')}</button>`;
    document.body.append(box);
    const big = box.querySelector('img');
    const caption = box.querySelector('.lightbox-caption');
    const count = box.querySelector('.lightbox-count');
    let set = [];
    let at = 0;

    const show = i => {
      at = (i + set.length) % set.length;
      const a = set[at];
      big.src = a.href;
      big.alt = a.querySelector('img')?.alt || '';
      caption.textContent = a.closest('figure')?.querySelector('figcaption')?.textContent.trim() || '';
      count.textContent = V.count(at + 1, set.length);
      box.classList.toggle('is-single', set.length < 2);
    };

    shots.forEach(a => a.addEventListener('click', e => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // new tab or window: let the browser do it
      e.preventDefault();
      set = shots.filter(s => s.dataset.lightbox === a.dataset.lightbox);
      show(set.indexOf(a));
      box.showModal();
    }));
    box.addEventListener('click', e => {
      if (e.target.closest('.lightbox-prev')) show(at - 1);
      else if (e.target.closest('.lightbox-next')) show(at + 1);
      else if (e.target.closest('.lightbox-close') || !e.target.closest('img, figcaption')) box.close();
    });
    box.addEventListener('keydown', e => {
      if (set.length < 2) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(at + 1); }
    });
    box.addEventListener('close', () => { big.removeAttribute('src'); });
  }

  /* ---------- Contact form ---------- */
  const form = document.getElementById('contact-form');
  if (!form) return;

  const statusEl = document.getElementById('form-status');
  const done = document.getElementById('form-done');
  const doneText = document.getElementById('form-done-text');
  const again = document.getElementById('form-again');
  const topic = document.getElementById('cf-topic');
  const submitBtn = form.querySelector('.btn-submit');
  const submitLabel = submitBtn.querySelector('.btn-label');
  const submitArrow = submitBtn.querySelector('.arrow');
  const spinner = document.createElement('span');
  spinner.className = 'spinner';
  spinner.setAttribute('aria-hidden', 'true');

  const fallbackEmail = form.dataset.fallbackEmail;

  // Links such as "Ask about a part" pick the matching topic in the form.
  document.querySelectorAll('a[data-topic]').forEach(a => {
    a.addEventListener('click', () => {
      const wanted = a.dataset.topic;
      if ([...topic.options].some(o => o.value === wanted)) topic.value = wanted;
    });
  });

  // Every visible message, in the page's language.
  const T = zh ? {
    name: { valueMissing: '请填写您的姓名。' },
    email: { valueMissing: '请填写您的电子邮箱。', typeMismatch: '请填写完整的电子邮箱地址，例如 name@company.com。' },
    message: { valueMissing: '请简单介绍您的咨询内容。', tooShort: '请再补充一些细节（至少 10 个字）。' },
    send: '发送咨询',
    sending: '正在发送…',
    done: d => `谢谢您，${d.name}。我们会尽快回复至 ${d.email}。`,
    mailApp: '您的邮件应用应已打开，留言已填好，确认后发送即可。如果没有打开，请直接发邮件至 ',
    tooLong: '等待时间过长，已停止发送。',
    failed: '抱歉，留言未能发送。',
    retry: '请重试，或直接发邮件至 ',
    end: '。',
  } : {
    name: { valueMissing: 'Please enter your name.' },
    email: { valueMissing: 'Please enter your email address.', typeMismatch: 'Please enter a full email address, like name@company.com.' },
    message: { valueMissing: 'Please tell us a little about your enquiry.', tooShort: 'Please add a little more detail (at least 10 characters).' },
    send: 'Send enquiry',
    sending: 'Sending…',
    done: d => `Thanks, ${d.name}. We will reply to ${d.email} as soon as we can.`,
    mailApp: 'Your email app should open with this message ready to send. If nothing opens, email us at ',
    tooLong: 'This is taking too long, so we stopped trying. ',
    failed: 'Sorry, your message could not be sent. ',
    retry: 'Please try again, or email us directly at ',
    end: '.',
  };
  // Enquiries from the Chinese page are marked, so they can be answered in Chinese.
  const siteLabel = zh ? 'Website enquiry (Chinese site)' : 'Website enquiry';
  const language = zh ? 'Chinese (中文)' : 'English';
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const required = [...form.querySelectorAll('[required]')];

  function problemWith(input) {
    const m = T[input.name] || {};
    const value = input.value.trim();
    if (!value) return m.valueMissing || input.validationMessage;
    if (input.type === 'email' && (input.validity.typeMismatch || !emailPattern.test(value))) return m.typeMismatch;
    if (input.minLength > 0 && value.length < input.minLength) return m.tooShort || input.validationMessage;
    if (!input.validity.valid) return input.validationMessage;
    return '';
  }

  function showProblem(input, text) {
    const el = document.getElementById(input.id + '-error');
    if (text) {
      el.textContent = text;
      el.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', el.id);
    } else {
      el.textContent = '';
      el.hidden = true;
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }

  for (const input of required) {
    // Check a field when the visitor leaves it, and clear the message as soon as it is fixed.
    input.addEventListener('blur', () => {
      if (input.value.trim() || form.dataset.tried) showProblem(input, problemWith(input));
    });
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid') === 'true') showProblem(input, problemWith(input));
    });
  }

  function setStatus(text, isError = false, linkEmail = false) {
    statusEl.textContent = '';
    statusEl.classList.toggle('is-error', isError);
    if (!text) return;
    statusEl.append(text);
    if (linkEmail && fallbackEmail) {
      const a = document.createElement('a');
      a.href = 'mailto:' + fallbackEmail;
      a.textContent = fallbackEmail;
      statusEl.append(a, T.end);
    }
  }

  function setSending(on) {
    submitBtn.disabled = on;
    form.setAttribute('aria-busy', String(on));
    submitLabel.textContent = on ? T.sending : T.send;
    if (on) submitArrow.replaceWith(spinner);
    else if (spinner.isConnected) spinner.replaceWith(submitArrow);
  }

  function collect() {
    const get = name => (form.elements[name]?.value || '').trim();
    return {
      name: get('name'),
      company: get('company'),
      email: get('email'),
      phone: get('phone'),
      topic: get('topic'),
      message: get('message'),
    };
  }

  function showDone(data) {
    form.hidden = true;
    done.hidden = false;
    doneText.textContent = T.done(data);
    done.focus();
    form.reset();
    delete form.dataset.tried;
  }

  // Used until a Web3Forms access key is added: opens the visitor's email app with the message filled in.
  function sendByEmailApp(data) {
    const subject = `${siteLabel}: ${data.topic}`;
    const body = [
      `Language: ${language}`,
      `Page: ${document.title}`,
      `Name: ${data.name}`,
      `Company: ${data.company || '-'}`,
      `Email: ${data.email}`,
      `Phone: ${data.phone || '-'}`,
      '',
      data.message,
    ].join('\n');
    const link = document.createElement('a');
    link.href = `mailto:${fallbackEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setStatus(T.mailApp, false, true);
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    form.dataset.tried = '1';
    setStatus('');

    let firstProblem = null;
    for (const input of required) {
      const text = problemWith(input);
      showProblem(input, text);
      if (text && !firstProblem) firstProblem = input;
    }
    if (firstProblem) { firstProblem.focus(); return; }

    const data = collect();

    // Spam bots tick the hidden box or submit within moments of the page opening.
    // They are shown the thank-you panel, but nothing is sent.
    if (form.elements.botcheck?.checked || Date.now() - openedAt < 3000) { showDone(data); return; }

    const endpoint = form.dataset.endpoint;
    const accessKey = (form.dataset.accessKey || '').trim();
    const hasKey = accessKey !== '' && !/^YOUR_/i.test(accessKey);

    if (!hasKey) {
      console.info('Contact form: no Web3Forms access key set on #contact-form, so the email app fallback is used.');
      sendByEmailApp(data);
      return;
    }

    setSending(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: accessKey,
          subject: `${siteLabel}: ${data.topic} (${data.name})`,
          from_name: 'Gas & Aero Power website',
          name: data.name,
          email: data.email,
          company: data.company || '-',
          phone: data.phone || '-',
          topic: data.topic,
          language,
          page: document.title,
          message: data.message,
        }),
        signal: controller.signal,
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.message || `HTTP ${res.status}`);
      showDone(data);
    } catch (err) {
      console.error('Contact form could not be sent:', err);
      const timedOut = err.name === 'AbortError';
      setStatus((timedOut ? T.tooLong : T.failed) + T.retry, true, true);
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  });

  again.addEventListener('click', () => {
    done.hidden = true;
    form.hidden = false;
    setStatus('');
    required.forEach(input => showProblem(input, ''));
    form.elements.name.focus();
  });
})();

/* ---------- 3D turbine in the hero ----------
   The still image shows straight away. Once the page has loaded, the live
   model (turbine3d.js + three.js) is fetched and fades in over it. Visitors who
   ask for reduced motion or to save data keep the still image. */
(() => {
  const stage = document.querySelector('[data-turbine]');
  if (!stage) return;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
  if (quiet) return;
  const start = () => import('./turbine3d.js?v=3')
    .then(m => m.mount(stage))
    .catch(err => console.warn('3D turbine unavailable, keeping the still image.', err));
  const later = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 2000 }) : setTimeout(start, 200));
  if (document.readyState === 'complete') later();
  else addEventListener('load', later, { once: true });
})();
