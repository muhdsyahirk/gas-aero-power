/* Gas & Aero Power: site behaviour
   - mobile menu
   - highlights the current section in the menu
   - contact form: validation and sending through Web3Forms
     (settings live on the <form> tag in index.html) */
(() => {
  'use strict';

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

  /* ---------- Current section in the menu ---------- */
  const navLinks = [...nav.querySelectorAll('a[href^="#"]:not(.btn)')];
  const markCurrent = id => {
    for (const a of navLinks) {
      if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
  };
  if ('IntersectionObserver' in window) {
    const spy = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) markCurrent(entry.target.dataset.nav || entry.target.id);
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('main > section').forEach(s => spy.observe(s));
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

  const messages = {
    name: { valueMissing: 'Please enter your name.' },
    email: {
      valueMissing: 'Please enter your email address.',
      typeMismatch: 'Please enter a full email address, like name@company.com.',
    },
    message: {
      valueMissing: 'Please tell us a little about your enquiry.',
      tooShort: 'Please add a little more detail (at least 10 characters).',
    },
  };
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const required = [...form.querySelectorAll('[required]')];

  function problemWith(input) {
    const m = messages[input.name] || {};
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
      statusEl.append(a, '.');
    }
  }

  function setSending(on) {
    submitBtn.disabled = on;
    form.setAttribute('aria-busy', String(on));
    submitLabel.textContent = on ? 'Sending…' : 'Send enquiry';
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
    doneText.textContent = `Thanks, ${data.name}. We will reply to ${data.email} as soon as we can.`;
    done.focus();
    form.reset();
    delete form.dataset.tried;
  }

  // Used until a Web3Forms access key is added: opens the visitor's email app with the message filled in.
  function sendByEmailApp(data) {
    const subject = `Website enquiry: ${data.topic}`;
    const body = [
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
    setStatus('Your email app should open with this message ready to send. If nothing opens, email us at ', false, true);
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

    if (form.elements.botcheck?.checked) return; // filled in by a spam bot

    const data = collect();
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
          subject: `Website enquiry: ${data.topic} (${data.name})`,
          from_name: 'Gas & Aero Power website',
          name: data.name,
          email: data.email,
          company: data.company || '-',
          phone: data.phone || '-',
          topic: data.topic,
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
      setStatus(
        (timedOut ? 'This is taking too long, so we stopped trying. ' : 'Sorry, your message could not be sent. ') +
        'Please try again, or email us directly at ',
        true, true
      );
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
