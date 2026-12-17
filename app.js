(() => {
  'use strict';

  /* ---------- Toast ---------- */
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  /* ---------- Theme (dark / light) ---------- */
  const htmlEl = document.documentElement;
  const themeToggleBtn = document.getElementById('theme-toggle');
  const themeIcon = document.getElementById('theme-icon');

  function applyTheme(theme) {
    htmlEl.setAttribute('data-theme', theme);
    if (themeIcon) themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
    try { localStorage.setItem('chien-portfolio-theme', theme); } catch (_) {}
  }
  const savedTheme = (() => { try { return localStorage.getItem('chien-portfolio-theme'); } catch (_) { return null; } })();
  applyTheme(savedTheme === 'light' ? 'light' : 'dark');
  themeToggleBtn?.addEventListener('click', () => {
    applyTheme(htmlEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });

  /* ---------- Subtle hover glow on cards ---------- */
  if (window.matchMedia('(pointer: fine)').matches) {
    document.querySelectorAll('.spotlight-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
      }, { passive: true });
    });
  }

  /* ---------- H-FWS news filter walkthrough (illustration, not live data) ---------- */
  const SAMPLES = {
    flood: {
      title: 'Mưa lớn gây ngập sâu 40cm tại đường Phạm Hùng, đoạn qua bến xe Mỹ Đình',
      steps: [
        { state: 'pass', label: 'ĐÃ ĐỌC', log: '[01] Đọc bài từ RSS, tách phần nội dung chính, bỏ tên báo và mục "tin liên quan".', cls: 'log-cyan' },
        { state: 'pass', label: 'QUA', log: '[02] Nội dung chính có địa danh Hà Nội ("Phạm Hùng", "Mỹ Đình") và từ khóa ngập ("ngập sâu", "mưa lớn").', cls: 'log-green' },
        { state: 'pass', label: 'LIÊN QUAN', log: '[03] Gemini: tin ngập, đường "Phạm Hùng", tóm tắt "Ngập sâu đoạn qua bến xe Mỹ Đình, nên tránh".', cls: 'log-gold' },
        { state: 'pass', label: 'ĐÃ KHỚP', log: '[04] PostGIS tìm phường chứa đoạn đường này.', cls: 'log-cyan' },
        { state: 'pass', label: 'ĐĂNG TIN', log: '[05] Lưu tin vào bản tin và gửi thông báo cho người dùng theo dõi phường đó.', cls: 'log-green' }
      ]
    },
    spam: {
      title: 'Thư mời chào giá gói thầu thiết bị văn phòng (Báo Hà Nội Mới)',
      steps: [
        { state: 'pass', label: 'ĐÃ ĐỌC', log: '[01] Đọc bài, bỏ tên báo "Hà Nội Mới" khỏi phần kiểm tra địa danh.', cls: 'log-cyan' },
        { state: 'reject', label: 'LOẠI', log: '[02] Bị luật cứng loại: khớp danh sách chặn ("thư mời chào giá", "gói thầu").', cls: 'log-red' },
        { state: 'skipped', label: 'BỎ QUA', log: '[03] Không gửi cho Gemini, nên không tốn lượt gọi AI.', cls: 'log-dim' },
        { state: 'skipped', label: 'BỎ QUA', log: '[04] Không cần tìm phường.', cls: 'log-dim' },
        { state: 'skipped', label: 'KHÔNG ĐĂNG', log: '[05] Tin bị loại, người dùng không thấy.', cls: 'log-green' }
      ]
    },
    offtopic: {
      title: 'Nhà ở kết hợp kinh doanh: Đừng để tầng 1 thành "bẫy lửa" tại quận Đống Đa',
      steps: [
        { state: 'pass', label: 'ĐÃ ĐỌC', log: '[01] Đọc bài, tách phần nội dung chính.', cls: 'log-cyan' },
        { state: 'pass', label: 'QUA', log: '[02] Có địa danh Hà Nội ("Đống Đa"), luật cứng không đủ để quyết định, chuyển cho AI.', cls: 'log-cyan' },
        { state: 'reject', label: 'LOẠI', log: '[03] Gemini: bài về phòng cháy nhà ở, không liên quan ngập hay giao thông.', cls: 'log-red' },
        { state: 'skipped', label: 'BỎ QUA', log: '[04] Không cần tìm phường.', cls: 'log-dim' },
        { state: 'skipped', label: 'KHÔNG ĐĂNG', log: '[05] Tin bị loại trước khi vào bản tin và thông báo.', cls: 'log-green' }
      ]
    }
  };

  let activeSampleKey = 'flood';
  let simRunning = false;
  const stageEls = Array.from(document.querySelectorAll('#sim-stages .stage'));
  const simConsole = document.getElementById('sim-console');
  const simRunBtn = document.getElementById('sim-run-btn');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function resetStages() {
    stageEls.forEach((el) => {
      el.classList.remove('running', 'pass', 'reject', 'skipped');
      const st = el.querySelector('.st-state');
      if (st) st.textContent = 'CHỜ';
    });
  }

  function appendLog(text, cls = 'log-dim') {
    if (!simConsole) return;
    const span = document.createElement('span');
    span.className = `log-line ${cls}`;
    span.textContent = text;
    simConsole.appendChild(span);
    simConsole.scrollTop = simConsole.scrollHeight;
  }

  async function runSimulation() {
    if (simRunning || !simConsole) return;
    simRunning = true;
    if (simRunBtn) simRunBtn.disabled = true;
    const sample = SAMPLES[activeSampleKey];
    resetStages();
    simConsole.innerHTML = '';
    appendLog(`Bài mẫu: "${sample.title}"`, 'log-dim');
    for (let i = 0; i < sample.steps.length; i++) {
      const step = sample.steps[i];
      const el = stageEls[i];
      if (!el) continue;
      if (step.state !== 'skipped') {
        el.classList.add('running');
        el.querySelector('.st-state').textContent = 'ĐANG XỬ LÝ';
        await sleep(380);
        el.classList.remove('running');
      } else {
        await sleep(140);
      }
      el.classList.add(step.state);
      el.querySelector('.st-state').textContent = step.label;
      appendLog(step.log, step.cls);
    }
    simRunning = false;
    if (simRunBtn) simRunBtn.disabled = false;
  }

  document.querySelectorAll('.sample-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (simRunning) return;
      document.querySelectorAll('.sample-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeSampleKey = btn.dataset.sample || 'flood';
      runSimulation();
    });
  });
  simRunBtn?.addEventListener('click', runSimulation);

  /* ---------- YouTube: load the player only on click ---------- */
  document.getElementById('video')?.addEventListener('click', function () {
    this.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/I2pPmcs_Was?autoplay=1&rel=0" title="Demo H-FWS" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
  }, { once: true });

  /* ---------- Screenshot lightbox ---------- */
  const galleryFigs = Array.from(document.querySelectorAll('#hfws-gallery figure'));
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbCaption = document.getElementById('lb-caption');
  let lbIndex = 0;

  function openLightbox(idx) {
    if (!lightbox || !galleryFigs.length) return;
    lbIndex = (idx + galleryFigs.length) % galleryFigs.length;
    const fig = galleryFigs[lbIndex];
    const img = fig.querySelector('img');
    const cap = fig.querySelector('figcaption');
    lbImg.src = img ? img.src : '';
    lbImg.alt = img ? img.alt : '';
    lbCaption.textContent = `${lbIndex + 1} / ${galleryFigs.length} · ${cap ? cap.textContent : ''}`;
    lightbox.classList.add('open');
  }
  const closeLightbox = () => lightbox?.classList.remove('open');

  galleryFigs.forEach((fig, idx) => fig.addEventListener('click', () => openLightbox(idx)));
  document.getElementById('lb-close')?.addEventListener('click', closeLightbox);
  document.getElementById('lb-prev')?.addEventListener('click', () => openLightbox(lbIndex - 1));
  document.getElementById('lb-next')?.addEventListener('click', () => openLightbox(lbIndex + 1));
  lightbox?.addEventListener('click', (e) => { if (e.target === lightbox) closeLightbox(); });
  document.addEventListener('keydown', (e) => {
    if (!lightbox?.classList.contains('open')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') openLightbox(lbIndex - 1);
    if (e.key === 'ArrowRight') openLightbox(lbIndex + 1);
  });

  /* ---------- Copy email ---------- */
  document.getElementById('copy-email-btn')?.addEventListener('click', () => {
    const email = 'ngchienabc123@gmail.com';
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(email).then(() => showToast('Đã sao chép email: ' + email));
    } else {
      showToast('Email: ' + email);
    }
  });
})();
