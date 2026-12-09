let currentFormat = 'png';
let currentQuality = 95;
let currentTab = null;

document.addEventListener('DOMContentLoaded', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = tab;
  updateFilenamePreview();
  initFormatButtons();
  initQualitySlider();
  initCaptureButton();

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'captureProgress') {
      setProgress(msg.pct);
      if (msg.status) setStatus(msg.status);
    }
  });
});

function getHostname(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'page'; }
}
function formatDate(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function sanitize(str) {
  return str.replace(/[^a-zA-Z0-9\-_.]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
}
function buildFilename(tab, fmt) {
  return `${sanitize(getHostname(tab.url))}_${formatDate(new Date())}.${fmt}`;
}
function updateFilenamePreview() {
  if (!currentTab) return;
  const host = sanitize(getHostname(currentTab.url));
  const date = formatDate(new Date());
  document.getElementById('filenamePreview').innerHTML =
    `<span>${host}</span>_<span>${date}</span>.<span>${currentFormat}</span>`;
}
function setStatus(msg, type = '') {
  const el = document.getElementById('status');
  el.textContent = msg;
  el.className = 'status' + (type ? ` ${type}` : '');
}
function setProgress(pct, visible = true) {
  document.getElementById('progressBar').classList.toggle('visible', visible);
  document.getElementById('progressFill').style.width = pct + '%';
}
function setCaptureState(state) {
  const btn = document.getElementById('captureBtn');
  btn.className = 'capture-btn' + (state !== 'idle' ? ` ${state}` : '');
  if (state === 'loading') {
    btn.innerHTML = '<div class="spinner"></div><span>Capture en cours…</span>';
  } else if (state === 'success') {
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg><span>Enregistré !</span>`;
  } else {
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7h4l1.6-2h3.8l1.6 2h3A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5v-9A1.5 1.5 0 0 1 4.5 7Z"/><circle cx="12" cy="13" r="3.4"/></svg><span>Capturer la page</span>`;
  }
}

function initFormatButtons() {
  const qg = document.getElementById('qualityGroup');
  document.querySelectorAll('.format-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.format-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFormat = btn.dataset.format;
      qg.style.opacity = currentFormat === 'png' ? '0.4' : '1';
      qg.style.pointerEvents = currentFormat === 'png' ? 'none' : '';
      updateFilenamePreview();
    });
  });
}

function initQualitySlider() {
  const slider = document.getElementById('qualitySlider');
  const value  = document.getElementById('qualityValue');
  slider.addEventListener('input', () => {
    currentQuality = parseInt(slider.value);
    value.textContent = currentQuality + '%';
  });
}

function initCaptureButton() {
  document.getElementById('captureBtn').addEventListener('click', startCapture);
}

async function startCapture() {
  if (!currentTab) return;
  setCaptureState('loading');
  setStatus('Initialisation…');
  setProgress(2);

  const filename = buildFilename(currentTab, currentFormat);
  const quality  = currentFormat === 'png' ? 1.0 : currentQuality / 100;

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'startCapture',
      tabId: currentTab.id,
      format: currentFormat,
      quality,
      filename
    });

    if (!response || !response.ok) throw new Error(response?.error || 'Échec inconnu');

    setProgress(100);
    setCaptureState('success');
    setStatus('✓ Enregistré : ' + filename, 'success');

    setTimeout(() => {
      setCaptureState('idle');
      setStatus('');
      setProgress(0, false);
      updateFilenamePreview();
    }, 3500);

  } catch (err) {
    setCaptureState('idle');
    setStatus('Erreur : ' + (err.message || 'échec'), 'error');
    setProgress(0, false);
  }
}
