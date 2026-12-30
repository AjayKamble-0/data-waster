class DataWaster {
  static MB = 1048576; // 1024 * 1024
  static STORAGE_KEY = 'data-waster-prefs-v2';
  static CHART_POINTS = 120; // 60 seconds at 500ms per sample
  static SAMPLE_INTERVAL_MS = 500;
  static UI_INTERVAL_MS = 100;
  static RANDOM_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  #running = false;
  #completed = false;
  #isDownloadMode = true;
  #isUploadMode = false;

  #bytesDownloaded = 0;
  #bytesUploaded = 0;
  #requestsCount = 0;
  #activeDlStreams = 0;
  #activeUlStreams = 0;

  #startTime = 0;
  #endTime = 0;
  #targetSize = 0;
  #threadCount = 16;

  #downloadControllers = [];
  #uploadControllers = [];

  #downloadFile = './data-waste.bin';
  #uploadEndpoint = './wastebin.html';

  #uiInterval = null;
  #sampleInterval = null;

  #langCode = 'en';
  #lang = {};
  #unit = 'MB/s'; // 'MB/s' | 'Mbps'
  #theme = 'dark'; // 'dark' | 'light'

  #firstResponseReceived = false;
  #lastSampleTime = 0;
  #lastSampleDlBytes = 0;
  #lastSampleUlBytes = 0;

  #liveDlMBs = 0;
  #liveUlMBs = 0;
  #liveTotalMBs = 0;
  #peakMBs = 0;

  // Rolling history of MB/s samples
  #historyDl = [];
  #historyUl = [];
  #historyTotal = [];

  // Reusable high-entropy character pool for fast uploads
  #entropyPool = '';
  #entropyPoolOffset = 0;

  // Screen Wake Lock
  #wakeLockEnabled = false;
  #wakeLockSentinel = null;

  // Cache of latest status state for re-translation
  #statusTone = 'info';
  #lastStatusKey = null;

  constructor() {
    this.cacheElements();
    this.loadPreferences();
    this.applyTheme(this.#theme, false);
    this.updateUnitUI();
    this.initEntropyPool();
    this.bindEvents();

    this.updateThreadValue();
    this.updateSizeHint();
    this.syncPresetHighlights();
    this.updateStartButtonState();
    this.updateStatusBadge('idle');
    this.resizeCanvas();
    this.drawChart();
    this.renderMetrics();

    this.loadLanguage(this.#langCode).then(() => {
      this.applyLanguage();
      this.updateThreadValue();
      this.renderMetrics();
    });
  }

  cacheElements() {
    // Controls
    this.threadCountInput = document.getElementById('threadCount');
    this.threadValueDisplay = document.getElementById('threadValue');
    this.threadTierBadge = document.getElementById('threadTier');
    this.startButton = document.getElementById('startButton');
    this.startButtonText = document.getElementById('startButtonText');
    this.ctaIcon = document.getElementById('ctaIcon');
    this.resetButton = document.getElementById('resetButton');
    this.dataSizeInput = document.getElementById('dataSize');
    this.sizeHumanHint = document.getElementById('sizeHumanHint');
    this.downloadOption = document.getElementById('downloadOption');
    this.uploadOption = document.getElementById('uploadOption');
    this.sizePresets = document.getElementById('sizePresets');
    this.threadPresets = document.getElementById('threadPresets');
    this.wakeLockToggle = document.getElementById('wakeLockToggle');
    this.toggleHint = document.getElementById('toggleHint');

    // Topbar toggles
    this.unitToggle = document.getElementById('unitToggle');
    this.unitLabel = document.getElementById('unitLabel');
    this.langToggle = document.getElementById('langToggle');
    this.langLabel = document.getElementById('langLabel');
    this.themeToggle = document.getElementById('themeToggle');
    this.themeColorMeta = document.getElementById('themeColorMeta');

    // KPI values
    this.totalBytesProcessedEl = document.getElementById('totalBytesProcessed');
    this.totalUnitEl = document.getElementById('totalUnit');
    this.targetTagEl = document.getElementById('targetTag');
    this.totalPercentSubEl = document.getElementById('totalPercentSub');

    this.totalTransferSpeedEl = document.getElementById('totalTransferSpeed');
    this.speedUnitEl = document.getElementById('speedUnit');
    this.speedTierTagEl = document.getElementById('speedTierTag');
    this.peakSpeedValueEl = document.getElementById('peakSpeedValue');
    this.peakUnitEl = document.getElementById('peakUnit');

    this.bytesDownloadedEl = document.getElementById('bytesDownloaded');
    this.dlUnitEl = document.getElementById('dlUnit');
    this.dlLiveSpeedEl = document.getElementById('dlLiveSpeed');
    this.dlShareSubEl = document.getElementById('dlShareSub');

    this.bytesUploadedEl = document.getElementById('bytesUploaded');
    this.ulUnitEl = document.getElementById('ulUnit');
    this.ulLiveSpeedEl = document.getElementById('ulLiveSpeed');
    this.ulShareSubEl = document.getElementById('ulShareSub');

    // Progress & Chart
    this.progressTrack = document.getElementById('progressTrack');
    this.progressPercentText = document.getElementById('progressPercentText');
    this.downloadProgressBar = document.getElementById('downloadProgress');
    this.uploadProgressBar = document.getElementById('uploadProgress');
    this.speedChart = document.getElementById('speedChart');
    this.chartCtx = this.speedChart.getContext('2d');
    this.chartEmpty = document.getElementById('chartEmpty');

    // Telemetry strip
    this.elapsedValueEl = document.getElementById('elapsedValue');
    this.etaValueEl = document.getElementById('etaValue');
    this.avgSpeedValueEl = document.getElementById('avgSpeedValue');
    this.streamsValueEl = document.getElementById('streamsValue');
    this.requestsValueEl = document.getElementById('requestsValue');

    // Status
    this.statusPill = document.getElementById('statusPill');
    this.statusBadgeText = document.getElementById('statusBadgeText');
    this.statusBanner = document.getElementById('statusBanner');
    this.statusMessage = document.getElementById('statusMessage');
  }

  bindEvents() {
    this.startButton.addEventListener('click', () => this.toggleOperation());
    this.resetButton.addEventListener('click', () => this.resetStats());
    this.threadCountInput.addEventListener('input', () => {
      this.updateThreadValue();
      this.syncPresetHighlights();
      this.savePreferences();
    });
    this.dataSizeInput.addEventListener('input', () => {
      this.updateSizeHint();
      this.syncPresetHighlights();
      this.renderMetrics();
      this.savePreferences();
    });

    this.downloadOption.addEventListener('click', () => this.toggleDirection('download'));
    this.uploadOption.addEventListener('click', () => this.toggleDirection('upload'));

    this.sizePresets.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-size]');
      if (!chip || this.#running) return;
      this.dataSizeInput.value = chip.dataset.size;
      this.updateSizeHint();
      this.syncPresetHighlights();
      this.renderMetrics();
      this.savePreferences();
    });

    this.threadPresets.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-threads]');
      if (!chip || this.#running) return;
      this.threadCountInput.value = chip.dataset.threads;
      this.updateThreadValue();
      this.syncPresetHighlights();
      this.savePreferences();
    });

    this.unitToggle.addEventListener('click', () => this.toggleUnit());
    this.langToggle.addEventListener('click', () => this.toggleLanguage());
    this.themeToggle.addEventListener('click', () => this.toggleTheme());
    this.wakeLockToggle.addEventListener('click', () => this.toggleWakeLock());

    document.addEventListener('keydown', (event) => {
      if (event.code !== 'Space') return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
      if (!this.startButton.disabled) {
        event.preventDefault();
        this.toggleOperation();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.#running && this.#wakeLockEnabled) {
        this.requestWakeLock();
      }
    });

    window.addEventListener('resize', () => {
      this.resizeCanvas();
      this.drawChart();
    });
  }

  /* ================= Preferences & Persistence ================= */

  loadPreferences() {
    this.#theme = 'dark';
    this.#langCode = navigator.language && navigator.language.startsWith('ko') ? 'ko' : 'en';

    try {
      const raw = localStorage.getItem(DataWaster.STORAGE_KEY);
      if (!raw) return;
      const prefs = JSON.parse(raw);

      if (prefs.theme === 'dark' || prefs.theme === 'light') this.#theme = prefs.theme;
      if (prefs.lang === 'en' || prefs.lang === 'ko') this.#langCode = prefs.lang;
      if (prefs.unit === 'MB/s' || prefs.unit === 'Mbps') this.#unit = prefs.unit;

      if (typeof prefs.dataSize === 'number' && prefs.dataSize >= 0 && prefs.dataSize <= 10000000) {
        this.dataSizeInput.value = String(prefs.dataSize);
      }
      if (typeof prefs.threads === 'number' && prefs.threads >= 1 && prefs.threads <= 64) {
        this.threadCountInput.value = String(prefs.threads);
      }
      if (typeof prefs.download === 'boolean') {
        this.setDirectionButtonState(this.downloadOption, prefs.download);
      }
      if (typeof prefs.upload === 'boolean') {
        this.setDirectionButtonState(this.uploadOption, prefs.upload);
      }
    } catch (err) {
      console.warn('Could not load saved preferences:', err);
    }
  }

  savePreferences() {
    try {
      const prefs = {
        theme: this.#theme,
        lang: this.#langCode,
        unit: this.#unit,
        dataSize: Number(this.dataSizeInput.value) || 0,
        threads: Number(this.threadCountInput.value) || 16,
        download: this.downloadOption.getAttribute('data-active') === 'true',
        upload: this.uploadOption.getAttribute('data-active') === 'true'
      };
      localStorage.setItem(DataWaster.STORAGE_KEY, JSON.stringify(prefs));
    } catch (err) {
      // Ignore storage quota / privacy mode errors
    }
  }

  /* ================= I18N / Theme / Unit ================= */

  async loadLanguage(code) {
    try {
      const response = await fetch(`./langs-${code}.json`);
      if (!response.ok) throw new Error('Failed to load language file');
      this.#lang = await response.json();
      this.#langCode = code;
      document.documentElement.lang = code;
    } catch (error) {
      console.warn('Error loading language file:', error);
      if (code !== 'en') {
        await this.loadLanguage('en');
      }
    }
  }

  t(key, fallback) {
    return this.#lang[key] || fallback;
  }

  applyLanguage() {
    const idKeys = [
      'title', 'desc', 'directionLabel', 'downloadLabel', 'downloadSub',
      'uploadLabel', 'uploadSub', 'sizeLabel', 'threadLabel',
      'totalProgressLabel', 'downloadProgressLabel', 'uploadProgressLabel',
      'totalSpeedLabel', 'peakLabel', 'throughputHeading',
      'legendDl', 'legendUl', 'legendTotal', 'chartEmptyText',
      'elapsedLabel', 'etaLabel', 'avgSpeedLabel', 'streamsLabel',
      'requestsLabel', 'wakeLockLabel', 'resetLabel', 'toggleHint',
      'footerCreditPrefix'
    ];

    idKeys.forEach((id) => {
      const el = document.getElementById(id);
      if (el && this.#lang[id]) {
        el.textContent = this.#lang[id];
      }
    });

    this.langLabel.textContent = this.#langCode.toUpperCase();
    this.startButtonText.textContent = this.#running
      ? this.t('stopButton', 'Stop')
      : this.t('startButton', 'Start');

    this.updateStatusBadge(this.getCurrentBadgeState());
    if (this.#lastStatusKey) {
      this.setStatus(this.t(this.#lastStatusKey, this.statusMessage.textContent), this.#statusTone, this.#lastStatusKey);
    }
  }

  async toggleLanguage() {
    const next = this.#langCode === 'en' ? 'ko' : 'en';
    await this.loadLanguage(next);
    this.applyLanguage();
    this.updateThreadValue();
    this.renderMetrics();
    this.savePreferences();
  }

  applyTheme(theme, persist = true) {
    this.#theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    if (this.themeColorMeta) {
      this.themeColorMeta.setAttribute('content', theme === 'dark' ? '#000000' : '#f1f5f9');
    }
    this.drawChart();
    if (persist) this.savePreferences();
  }

  toggleTheme() {
    this.applyTheme(this.#theme === 'dark' ? 'light' : 'dark', true);
  }

  updateUnitUI() {
    this.unitLabel.textContent = this.#unit;
    this.speedUnitEl.textContent = this.#unit;
    this.peakUnitEl.textContent = this.#unit;
  }

  toggleUnit() {
    this.#unit = this.#unit === 'MB/s' ? 'Mbps' : 'MB/s';
    this.updateUnitUI();
    this.renderMetrics();
    this.drawChart();
    this.savePreferences();
  }

  formatSpeedValue(mbs) {
    return this.#unit === 'Mbps' ? mbs * 8 : mbs;
  }

  formatSpeedString(mbs) {
    const val = this.formatSpeedValue(mbs);
    if (val >= 1000) return `${(val / 1000).toFixed(2)} ${this.#unit === 'Mbps' ? 'Gbps' : 'GB/s'}`;
    return `${val.toFixed(2)} ${this.#unit}`;
  }

  formatBytesParts(bytes) {
    const mb = bytes / DataWaster.MB;
    if (mb >= 1024 * 1024) {
      return { value: (mb / (1024 * 1024)).toFixed(2), unit: 'TB' };
    }
    if (mb >= 1024) {
      return { value: (mb / 1024).toFixed(2), unit: 'GB' };
    }
    return { value: mb.toFixed(2), unit: 'MB' };
  }

  formatBytes(bytes) {
    const p = this.formatBytesParts(bytes);
    return `${p.value} ${p.unit}`;
  }

  formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '--:--';
    const total = Math.floor(seconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  /* ================= Controls & State Helpers ================= */

  setDirectionButtonState(btn, active) {
    btn.setAttribute('data-active', String(active));
    btn.setAttribute('aria-pressed', String(active));
    btn.classList.toggle('active', active);
  }

  toggleDirection(type) {
    if (this.#running) return;
    const btn = type === 'download' ? this.downloadOption : this.uploadOption;
    const next = btn.getAttribute('data-active') !== 'true';
    this.setDirectionButtonState(btn, next);
    this.updateStartButtonState();
    this.savePreferences();
  }

  updateStartButtonState() {
    const dlActive = this.downloadOption.getAttribute('data-active') === 'true';
    const ulActive = this.uploadOption.getAttribute('data-active') === 'true';
    const anySelected = dlActive || ulActive;
    this.startButton.disabled = !anySelected;
    this.toggleHint.classList.toggle('is-error', !anySelected);
  }

  updateThreadValue() {
    this.#threadCount = parseInt(this.threadCountInput.value, 10) || 1;
    this.threadValueDisplay.textContent = this.#threadCount;

    let tierKey = 'tierLight';
    let tierFallback = 'Light';
    if (this.#threadCount >= 48) {
      tierKey = 'tierTurbo';
      tierFallback = 'Turbo';
    } else if (this.#threadCount >= 24) {
      tierKey = 'tierAggressive';
      tierFallback = 'Aggressive';
    } else if (this.#threadCount >= 10) {
      tierKey = 'tierBalanced';
      tierFallback = 'Balanced';
    }
    this.threadTierBadge.textContent = this.t(tierKey, tierFallback);
  }

  updateSizeHint() {
    const raw = this.dataSizeInput.value.trim();
    const mb = Number(raw);
    if (raw === '' || Number.isNaN(mb) || mb < 0) {
      this.sizeHumanHint.textContent = '—';
      return;
    }
    if (mb === 0) {
      this.sizeHumanHint.textContent = '∞';
      return;
    }
    if (mb >= 1024 * 1024) {
      this.sizeHumanHint.textContent = `= ${(mb / (1024 * 1024)).toFixed(2)} TB`;
    } else if (mb >= 1024) {
      this.sizeHumanHint.textContent = `= ${(mb / 1024).toFixed(2)} GB`;
    } else {
      this.sizeHumanHint.textContent = `= ${mb.toFixed(0)} MB`;
    }
  }

  syncPresetHighlights() {
    const currentSize = this.dataSizeInput.value.trim();
    this.sizePresets.querySelectorAll('[data-size]').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.size === currentSize);
    });

    const currentThreads = String(this.threadCountInput.value);
    this.threadPresets.querySelectorAll('[data-threads]').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.threads === currentThreads);
    });
  }

  setControlsDisabled(disabled) {
    this.dataSizeInput.disabled = disabled;
    this.downloadOption.disabled = disabled;
    this.uploadOption.disabled = disabled;
    this.threadCountInput.disabled = disabled;
    this.resetButton.disabled = disabled;
    this.sizePresets.querySelectorAll('button').forEach((b) => { b.disabled = disabled; });
    this.threadPresets.querySelectorAll('button').forEach((b) => { b.disabled = disabled; });
  }

  getCurrentBadgeState() {
    if (this.#running) {
      return this.#targetSize === 0 ? 'infinite' : 'running';
    }
    return this.#completed ? 'completed' : 'idle';
  }

  updateStatusBadge(state) {
    this.statusPill.setAttribute('data-state', state);
    const map = {
      idle: ['statusIdle', 'Idle'],
      running: ['statusRunning', 'Running'],
      infinite: ['statusInfinite', 'Infinite'],
      completed: ['statusCompleted', 'Completed']
    };
    const [key, fallback] = map[state] || map.idle;
    this.statusBadgeText.textContent = this.t(key, fallback);
  }

  setStatus(message, tone = 'info', statusKey = null) {
    this.#statusTone = tone;
    this.#lastStatusKey = statusKey;
    if (!message) {
      this.statusBanner.hidden = true;
      this.statusMessage.textContent = '';
      return;
    }
    this.statusBanner.hidden = false;
    this.statusBanner.setAttribute('data-tone', tone);
    this.statusMessage.textContent = message;
  }

  updateCtaButton(running) {
    this.startButton.classList.toggle('is-stop', running);
    this.startButtonText.textContent = running
      ? this.t('stopButton', 'Stop')
      : this.t('startButton', 'Start');

    this.ctaIcon.innerHTML = running
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"></rect></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
  }

  /* ================= Wake Lock ================= */

  async toggleWakeLock() {
    if (!('wakeLock' in navigator)) {
      this.setStatus(this.t('wakeLockUnsupported', 'Screen Wake Lock is not supported in this browser.'), 'warning', 'wakeLockUnsupported');
      return;
    }

    this.#wakeLockEnabled = !this.#wakeLockEnabled;
    this.wakeLockToggle.classList.toggle('active', this.#wakeLockEnabled);
    this.wakeLockToggle.setAttribute('aria-pressed', String(this.#wakeLockEnabled));

    if (this.#wakeLockEnabled && this.#running) {
      await this.requestWakeLock();
    } else if (!this.#wakeLockEnabled) {
      await this.releaseWakeLock();
    }
  }

  async requestWakeLock() {
    if (!('wakeLock' in navigator)) return;
    try {
      this.#wakeLockSentinel = await navigator.wakeLock.request('screen');
      this.#wakeLockSentinel.addEventListener('release', () => {
        this.#wakeLockSentinel = null;
      });
    } catch (err) {
      this.setStatus(this.t('wakeLockError', 'Could not activate Screen Wake Lock.'), 'warning', 'wakeLockError');
    }
  }

  async releaseWakeLock() {
    if (this.#wakeLockSentinel) {
      try {
        await this.#wakeLockSentinel.release();
      } catch (err) {
        // Ignore release errors
      }
      this.#wakeLockSentinel = null;
    }
  }

  /* ================= Entropy Pool (Fast High-Entropy Uploads) ================= */

  initEntropyPool() {
    const poolSize = 262144; // 256 KB reusable random ASCII pool
    const chars = DataWaster.RANDOM_ALPHABET;
    const len = chars.length;
    const bytes = new Uint8Array(poolSize);

    // crypto.getRandomValues max chunk is 65536 bytes
    for (let i = 0; i < poolSize; i += 65536) {
      const slice = bytes.subarray(i, Math.min(i + 65536, poolSize));
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(slice);
      } else {
        for (let j = 0; j < slice.length; j++) {
          slice[j] = Math.floor(Math.random() * 256);
        }
      }
    }

    const out = new Array(poolSize);
    for (let i = 0; i < poolSize; i++) {
      out[i] = chars.charAt(bytes[i] % len);
    }
    this.#entropyPool = out.join('');
    this.#entropyPoolOffset = 0;
  }

  getRandomString(length) {
    const poolLen = this.#entropyPool.length;
    if (this.#entropyPoolOffset + length > poolLen) {
      // Wrap cleanly with a random jump to avoid repeating sequences
      this.#entropyPoolOffset = Math.floor(Math.random() * Math.max(1, poolLen - length));
    }
    const slice = this.#entropyPool.slice(this.#entropyPoolOffset, this.#entropyPoolOffset + length);
    this.#entropyPoolOffset += Math.max(1, Math.floor(length * 0.73) + 17);
    return slice;
  }

  /* ================= Transfer Lifecycle ================= */

  toggleOperation() {
    if (this.#running) {
      this.stop(false);
    } else {
      this.start();
    }
  }

  resetStats() {
    if (this.#running) return;
    this.#bytesDownloaded = 0;
    this.#bytesUploaded = 0;
    this.#requestsCount = 0;
    this.#activeDlStreams = 0;
    this.#activeUlStreams = 0;
    this.#startTime = 0;
    this.#endTime = 0;
    this.#completed = false;
    this.#liveDlMBs = 0;
    this.#liveUlMBs = 0;
    this.#liveTotalMBs = 0;
    this.#peakMBs = 0;
    this.#historyDl = [];
    this.#historyUl = [];
    this.#historyTotal = [];

    this.chartEmpty.classList.remove('is-hidden');
    this.updateStatusBadge('idle');
    this.renderMetrics();
    this.drawChart();
    this.setStatus(this.t('resetMessage', 'Session counters and chart cleared.'), 'info', 'resetMessage');
  }

  start() {
    const dlActive = this.downloadOption.getAttribute('data-active') === 'true';
    const ulActive = this.uploadOption.getAttribute('data-active') === 'true';

    if (!dlActive && !ulActive) {
      this.setStatus(this.t('noDirectionError', 'Please select at least one direction (Download or Upload).'), 'warning', 'noDirectionError');
      return;
    }

    const rawSizeMB = Number(this.dataSizeInput.value);
    if (this.dataSizeInput.value.trim() === '' || Number.isNaN(rawSizeMB) || rawSizeMB < 0) {
      this.setStatus(this.t('invalidSizeError', 'Please enter a valid data size (0 or greater).'), 'error', 'invalidSizeError');
      return;
    }

    this.#isDownloadMode = dlActive;
    this.#isUploadMode = ulActive;
    this.#targetSize = Math.round(rawSizeMB * DataWaster.MB);

    // Reset session metrics
    this.#bytesDownloaded = 0;
    this.#bytesUploaded = 0;
    this.#requestsCount = 0;
    this.#activeDlStreams = 0;
    this.#activeUlStreams = 0;
    this.#downloadControllers = [];
    this.#uploadControllers = [];
    this.#firstResponseReceived = false;
    this.#completed = false;

    this.#liveDlMBs = 0;
    this.#liveUlMBs = 0;
    this.#liveTotalMBs = 0;
    this.#peakMBs = 0;
    this.#historyDl = [];
    this.#historyUl = [];
    this.#historyTotal = [];

    this.#startTime = Date.now();
    this.#endTime = 0;
    this.#lastSampleTime = this.#startTime;
    this.#lastSampleDlBytes = 0;
    this.#lastSampleUlBytes = 0;

    this.#running = true;
    document.body.classList.add('is-running');
    this.chartEmpty.classList.add('is-hidden');

    this.setControlsDisabled(true);
    this.updateCtaButton(true);
    this.updateStatusBadge(this.#targetSize === 0 ? 'infinite' : 'running');

    if (this.#targetSize === 0) {
      this.setStatus(this.t('infiniteModeMessage', 'Running in infinite mode until you press Stop.'), 'info', 'infiniteModeMessage');
    } else {
      this.setStatus('', 'info', null);
    }

    if (this.#wakeLockEnabled) {
      this.requestWakeLock();
    }

    this.renderMetrics();
    this.drawChart();

    this.#uiInterval = setInterval(() => this.renderMetrics(), DataWaster.UI_INTERVAL_MS);
    this.#sampleInterval = setInterval(() => this.sampleThroughput(), DataWaster.SAMPLE_INTERVAL_MS);

    // Split threads cleanly so both modes always get at least 1 stream
    let dlThreads = 0;
    let ulThreads = 0;
    if (this.#isDownloadMode && this.#isUploadMode) {
      dlThreads = Math.max(1, Math.ceil(this.#threadCount / 2));
      ulThreads = Math.max(1, Math.floor(this.#threadCount / 2));
    } else if (this.#isDownloadMode) {
      dlThreads = this.#threadCount;
    } else {
      ulThreads = this.#threadCount;
    }

    if (this.#isDownloadMode) {
      this.startDownload(dlThreads);
    }
    if (this.#isUploadMode) {
      this.startUpload(ulThreads);
    }
  }

  stop(fromCompletion = false) {
    if (!this.#running && !fromCompletion) return;

    this.#running = false;
    this.#endTime = Date.now();
    document.body.classList.remove('is-running');

    this.#downloadControllers.forEach((c) => c?.abort());
    this.#uploadControllers.forEach((c) => c?.abort());
    this.#downloadControllers = [];
    this.#uploadControllers = [];
    this.#activeDlStreams = 0;
    this.#activeUlStreams = 0;

    if (this.#uiInterval) {
      clearInterval(this.#uiInterval);
      this.#uiInterval = null;
    }
    if (this.#sampleInterval) {
      clearInterval(this.#sampleInterval);
      this.#sampleInterval = null;
    }

    this.releaseWakeLock();
    this.setControlsDisabled(false);
    this.updateCtaButton(false);

    if (!fromCompletion) {
      this.updateStatusBadge('idle');
      const total = this.#bytesDownloaded + this.#bytesUploaded;
      const elapsed = this.getElapsedSeconds();
      const msg = this.t('stoppedMessage', 'Stopped at {size} ({dl} down / {ul} up) in {time}.')
        .replace('{size}', this.formatBytes(total))
        .replace('{dl}', this.formatBytes(this.#bytesDownloaded))
        .replace('{ul}', this.formatBytes(this.#bytesUploaded))
        .replace('{time}', this.formatDuration(elapsed));
      this.setStatus(msg, 'info', null);
    }

    this.sampleThroughput();
    this.renderMetrics();
  }

  completeOperation() {
    if (!this.#running) return;
    this.#completed = true;
    this.stop(true);
    this.updateStatusBadge('completed');

    const total = this.#bytesDownloaded + this.#bytesUploaded;
    const elapsed = this.getElapsedSeconds();
    const avgMBs = elapsed > 0 ? (total / DataWaster.MB) / elapsed : 0;

    let modeText = this.t('modeDownload', 'download');
    if (this.#isDownloadMode && this.#isUploadMode) {
      modeText = this.t('modeBoth', 'download and upload');
    } else if (this.#isUploadMode) {
      modeText = this.t('modeUpload', 'upload');
    }

    const msg = this.t('completionMessage', 'Completed {mode} of {size} in {time} (avg {avg}).')
      .replace('{mode}', modeText)
      .replace('{size}', this.formatBytes(total))
      .replace('{time}', this.formatDuration(elapsed))
      .replace('{avg}', this.formatSpeedString(avgMBs));
    this.setStatus(msg, 'success', null);
  }

  isComplete() {
    if (this.#targetSize === 0) return false;
    return (this.#bytesDownloaded + this.#bytesUploaded) >= this.#targetSize;
  }

  addBytes(kind, amount) {
    if (amount <= 0) return false;
    if (this.#targetSize > 0) {
      const remaining = this.#targetSize - (this.#bytesDownloaded + this.#bytesUploaded);
      if (remaining <= 0) return true;
      const toAdd = Math.min(amount, remaining);
      if (kind === 'dl') this.#bytesDownloaded += toAdd;
      else this.#bytesUploaded += toAdd;
      return (this.#bytesDownloaded + this.#bytesUploaded) >= this.#targetSize;
    }

    // Infinite mode: always add the full amount!
    if (kind === 'dl') this.#bytesDownloaded += amount;
    else this.#bytesUploaded += amount;
    return false;
  }

  getElapsedSeconds() {
    if (this.#startTime === 0) return 0;
    const end = this.#running ? Date.now() : (this.#endTime || Date.now());
    return Math.max(0, (end - this.#startTime) / 1000);
  }

  /* ================= Download Engine ================= */

  async startDownload(threadCount) {
    const fileSize = await this.getFileSize();
    if (!this.#running) return;

    const effectiveSize = fileSize > 0 ? fileSize : (this.#targetSize > 0 ? this.#targetSize : 0);

    // If we know the file size, split into byte-range requests; otherwise stream full file
    if (effectiveSize > 0) {
      const maxSpan = this.#targetSize > 0 ? Math.min(effectiveSize, this.#targetSize) : effectiveSize;
      const sizePerThread = Math.ceil(maxSpan / threadCount);

      for (let i = 0; i < threadCount; i++) {
        const start = i * sizePerThread;
        const end = Math.min(start + sizePerThread - 1, effectiveSize - 1);
        if (start < effectiveSize) {
          this.downloadChunk(i, start, end);
        } else {
          this.downloadWithoutRange(i);
        }
      }
    } else {
      for (let i = 0; i < threadCount; i++) {
        this.downloadWithoutRange(i);
      }
    }
  }

  async downloadChunk(threadId, start, end) {
    if (!this.#running) return;
    const controller = new AbortController();
    this.#downloadControllers[threadId] = controller;
    this.#activeDlStreams++;

    let fallbackTriggered = false;

    try {
      while (this.#running && !this.isComplete()) {
        try {
          const url = `${this.#downloadFile}?t=${Date.now()}-${threadId}-${Math.random().toString(36).slice(2, 8)}`;
          this.#requestsCount++;

          const response = await fetch(url, {
            headers: {
              'Range': `bytes=${start}-${end}`,
              'Accept-Encoding': 'identity'
            },
            cache: 'no-store',
            signal: controller.signal
          });

          this.#firstResponseReceived = true;

          if (response.status === 416 || (!response.ok && response.status !== 206)) {
            fallbackTriggered = true;
            break;
          }

          if (!response.body || !response.body.getReader) {
            const buf = await response.arrayBuffer();
            if (this.addBytes('dl', buf.byteLength)) {
              this.completeOperation();
              return;
            }
          } else {
            const reader = response.body.getReader();
            while (this.#running && !this.isComplete()) {
              const { done, value } = await reader.read();
              if (done || !this.#running) break;
              if (value && value.length > 0 && this.addBytes('dl', value.length)) {
                this.completeOperation();
                return;
              }
            }
          }

          if (this.#running && !this.isComplete()) {
            await this.sleep(30);
          }
        } catch (error) {
          if (error.name === 'AbortError') return;
          if (this.#running && !this.isComplete()) {
            await this.sleep(150);
          }
        }
      }
    } finally {
      this.#activeDlStreams = Math.max(0, this.#activeDlStreams - 1);
    }

    if (fallbackTriggered && this.#running && !this.isComplete()) {
      this.downloadWithoutRange(threadId);
    }
  }

  async downloadWithoutRange(threadId) {
    if (!this.#running) return;
    const controller = new AbortController();
    this.#downloadControllers[threadId] = controller;
    this.#activeDlStreams++;

    try {
      while (this.#running && !this.isComplete()) {
        try {
          const url = `${this.#downloadFile}?t=${Date.now()}-${threadId}-${Math.random().toString(36).slice(2, 8)}`;
          this.#requestsCount++;

          const response = await fetch(url, {
            headers: { 'Accept-Encoding': 'identity' },
            cache: 'no-store',
            signal: controller.signal
          });

          this.#firstResponseReceived = true;

          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }

          if (!response.body || !response.body.getReader) {
            const buf = await response.arrayBuffer();
            if (this.addBytes('dl', buf.byteLength)) {
              this.completeOperation();
              return;
            }
          } else {
            const reader = response.body.getReader();
            while (this.#running && !this.isComplete()) {
              const { done, value } = await reader.read();
              if (done || !this.#running) break;
              if (value && value.length > 0 && this.addBytes('dl', value.length)) {
                this.completeOperation();
                return;
              }
            }
          }

          if (this.#running && !this.isComplete()) {
            await this.sleep(40);
          }
        } catch (error) {
          if (error.name === 'AbortError') return;
          if (this.#running && !this.isComplete()) {
            await this.sleep(350);
          }
        }
      }
    } finally {
      this.#activeDlStreams = Math.max(0, this.#activeDlStreams - 1);
    }
  }

  /* ================= Upload Engine ================= */

  startUpload(threadCount) {
    for (let i = 0; i < threadCount; i++) {
      this.uploadChunk(i);
    }
  }

  async uploadChunk(threadId) {
    if (!this.#running) return;
    const controller = new AbortController();
    this.#uploadControllers[threadId] = controller;
    this.#activeUlStreams++;

    try {
      while (this.#running && !this.isComplete()) {
        try {
          const queryParamData = this.getRandomString(4000);
          const randomHeaders = {};
          let headerBytesTotal = 0;

          for (let i = 0; i < 16; i++) {
            const headerName = `X-R-${this.getRandomString(8)}`;
            const headerValue = this.getRandomString(4000);
            randomHeaders[headerName] = headerValue;
            headerBytesTotal += headerName.length + 2 + headerValue.length;
          }

          const totalTransferSize = queryParamData.length + headerBytesTotal;
          const url = `${this.#uploadEndpoint}?w=${queryParamData}`;
          this.#requestsCount++;

          try {
            await fetch(url, {
              method: 'GET',
              headers: {
                'Content-Encoding': 'identity',
                ...randomHeaders
              },
              cache: 'no-store',
              signal: controller.signal
            });
            this.#firstResponseReceived = true;
          } catch (fetchError) {
            if (fetchError.name === 'AbortError') return;
            this.#firstResponseReceived = true;
          }

          if (this.addBytes('ul', totalTransferSize)) {
            this.completeOperation();
            return;
          }
        } catch (error) {
          if (error.name === 'AbortError') return;
        }

        if (this.#running && !this.isComplete()) {
          await this.sleep(25);
        }
      }
    } finally {
      this.#activeUlStreams = Math.max(0, this.#activeUlStreams - 1);
    }
  }

  async getFileSize() {
    try {
      const response = await fetch(this.#downloadFile, {
        method: 'HEAD',
        cache: 'no-store'
      });
      if (!response.ok) return 0;
      const contentLength = response.headers.get('Content-Length');
      return contentLength ? parseInt(contentLength, 10) : 0;
    } catch (err) {
      return 0;
    }
  }

  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /* ================= Telemetry Sampling & Rendering ================= */

  sampleThroughput() {
    const now = Date.now();
    const dt = (now - this.#lastSampleTime) / 1000;
    if (dt <= 0.05) return;

    const dlDelta = Math.max(0, this.#bytesDownloaded - this.#lastSampleDlBytes);
    const ulDelta = Math.max(0, this.#bytesUploaded - this.#lastSampleUlBytes);

    const instDl = (dlDelta / DataWaster.MB) / dt;
    const instUl = (ulDelta / DataWaster.MB) / dt;
    const instTotal = instDl + instUl;

    // Gentle exponential smoothing for readable gauges while keeping spikes crisp
    const alpha = this.#historyTotal.length === 0 ? 1 : 0.55;
    this.#liveDlMBs = this.#liveDlMBs * (1 - alpha) + instDl * alpha;
    this.#liveUlMBs = this.#liveUlMBs * (1 - alpha) + instUl * alpha;
    this.#liveTotalMBs = this.#liveDlMBs + this.#liveUlMBs;

    if (instTotal > this.#peakMBs) this.#peakMBs = instTotal;

    this.#lastSampleTime = now;
    this.#lastSampleDlBytes = this.#bytesDownloaded;
    this.#lastSampleUlBytes = this.#bytesUploaded;

    if (this.#running || this.#historyTotal.length > 0) {
      this.#historyDl.push(this.#liveDlMBs);
      this.#historyUl.push(this.#liveUlMBs);
      this.#historyTotal.push(this.#liveTotalMBs);

      if (this.#historyTotal.length > DataWaster.CHART_POINTS) {
        this.#historyDl.shift();
        this.#historyUl.shift();
        this.#historyTotal.shift();
      }
      this.drawChart();
    }
  }

  renderMetrics() {
    const totalBytes = this.#bytesDownloaded + this.#bytesUploaded;
    const elapsed = this.getElapsedSeconds();
    const avgMBs = elapsed > 0 ? (totalBytes / DataWaster.MB) / elapsed : 0;

    // Use live smoothed speed while running, avg speed after stopping
    const displaySpeedMBs = this.#running ? this.#liveTotalMBs : 0;

    // Totals (auto-scaled MB / GB / TB)
    const totalParts = this.formatBytesParts(totalBytes);
    this.totalBytesProcessedEl.textContent = totalParts.value;
    this.totalUnitEl.textContent = totalParts.unit;

    const dlParts = this.formatBytesParts(this.#bytesDownloaded);
    this.bytesDownloadedEl.textContent = dlParts.value;
    this.dlUnitEl.textContent = dlParts.unit;

    const ulParts = this.formatBytesParts(this.#bytesUploaded);
    this.bytesUploadedEl.textContent = ulParts.value;
    this.ulUnitEl.textContent = ulParts.unit;

    // Target badge & percentage
    const inputTargetMB = Math.max(0, Number(this.dataSizeInput.value) || 0);
    const activeTargetBytes = this.#running || this.#completed || totalBytes > 0
      ? this.#targetSize
      : Math.round(inputTargetMB * DataWaster.MB);

    if (activeTargetBytes === 0) {
      this.targetTagEl.textContent = '∞';
      this.totalPercentSubEl.textContent = this.t('infiniteTarget', 'Infinite mode');
    } else {
      this.targetTagEl.textContent = this.formatBytes(activeTargetBytes);
      const pct = Math.min(100, (totalBytes / activeTargetBytes) * 100);
      this.totalPercentSubEl.textContent = this.t('ofTarget', '{pct}% of target').replace('{pct}', pct.toFixed(1));
    }

    // Shares
    const dlShare = totalBytes > 0 ? (this.#bytesDownloaded / totalBytes) * 100 : 0;
    const ulShare = totalBytes > 0 ? (this.#bytesUploaded / totalBytes) * 100 : 0;
    this.dlShareSubEl.textContent = this.t('shareOfSession', '{pct}% of session').replace('{pct}', dlShare.toFixed(0));
    this.ulShareSubEl.textContent = this.t('shareOfSession', '{pct}% of session').replace('{pct}', ulShare.toFixed(0));

    // Speeds
    const speedVal = this.formatSpeedValue(displaySpeedMBs);
    if (speedVal >= 1000) {
      this.totalTransferSpeedEl.textContent = (speedVal / 1000).toFixed(2);
      this.speedUnitEl.textContent = this.#unit === 'Mbps' ? 'Gbps' : 'GB/s';
    } else {
      this.totalTransferSpeedEl.textContent = speedVal.toFixed(2);
      this.speedUnitEl.textContent = this.#unit;
    }

    const peakVal = this.formatSpeedValue(this.#peakMBs);
    this.peakSpeedValueEl.textContent = peakVal.toFixed(2);
    this.peakUnitEl.textContent = this.#unit;

    this.dlLiveSpeedEl.textContent = this.formatSpeedString(this.#running ? this.#liveDlMBs : 0);
    this.ulLiveSpeedEl.textContent = this.formatSpeedString(this.#running ? this.#liveUlMBs : 0);

    // Speed tier badge
    if (!this.#running) {
      this.speedTierTagEl.textContent = this.t(this.#completed ? 'statusCompleted' : 'tierReady', this.#completed ? 'Completed' : 'Ready');
    } else if (displaySpeedMBs >= 50) {
      this.speedTierTagEl.textContent = this.t('tierTurbo', 'Turbo');
    } else if (displaySpeedMBs >= 15) {
      this.speedTierTagEl.textContent = this.t('tierAggressive', 'Aggressive');
    } else if (displaySpeedMBs >= 2) {
      this.speedTierTagEl.textContent = this.t('tierBalanced', 'Balanced');
    } else {
      this.speedTierTagEl.textContent = this.t('tierLight', 'Light');
    }

    // Progress bar
    let dlPct = 0;
    let ulPct = 0;
    let totalPct = 0;
    if (activeTargetBytes > 0) {
      dlPct = Math.min(100, (this.#bytesDownloaded / activeTargetBytes) * 100);
      ulPct = Math.min(100 - dlPct, (this.#bytesUploaded / activeTargetBytes) * 100);
      totalPct = Math.min(100, (totalBytes / activeTargetBytes) * 100);
      this.progressPercentText.textContent = `${totalPct.toFixed(1)}%`;
    } else if (this.#running) {
      const pulse = 35 * Math.sin(((Date.now() % 4000) / 4000) * Math.PI * 2) + 50;
      if (this.#isDownloadMode && this.#isUploadMode) {
        dlPct = pulse * (totalBytes > 0 ? Math.max(0.15, dlShare / 100) : 0.5);
        ulPct = Math.max(0, pulse - dlPct);
      } else if (this.#isDownloadMode) {
        dlPct = pulse;
      } else {
        ulPct = pulse;
      }
      this.progressPercentText.textContent = '∞';
    } else {
      this.progressPercentText.textContent = '0.0%';
    }

    this.downloadProgressBar.style.width = `${dlPct}%`;
    this.uploadProgressBar.style.width = `${ulPct}%`;
    this.progressTrack.setAttribute('aria-valuenow', totalPct.toFixed(1));

    // Telemetry strip
    this.elapsedValueEl.textContent = this.formatDuration(elapsed);
    this.avgSpeedValueEl.textContent = this.formatSpeedString(avgMBs);
    this.streamsValueEl.textContent = `${this.#activeDlStreams} / ${this.#activeUlStreams}`;
    this.requestsValueEl.textContent = this.#requestsCount.toLocaleString();

    if (this.#running && activeTargetBytes > 0) {
      const remainingBytes = Math.max(0, activeTargetBytes - totalBytes);
      const speedForEta = displaySpeedMBs > 0.05 ? displaySpeedMBs : avgMBs;
      const etaSec = speedForEta > 0.05 ? (remainingBytes / DataWaster.MB) / speedForEta : NaN;
      this.etaValueEl.textContent = this.formatDuration(etaSec);
    } else if (this.#completed) {
      this.etaValueEl.textContent = '00:00';
    } else {
      this.etaValueEl.textContent = '--:--';
    }

    // Slow network warning
    if (
      this.#running &&
      this.#targetSize > 0 &&
      this.#firstResponseReceived &&
      elapsed > 25 &&
      avgMBs < 1 &&
      this.#lastStatusKey !== 'slowNetworkWarning'
    ) {
      this.setStatus(
        this.t('slowNetworkWarning', 'Your network is below 1 MB/s — wasting large targets may take a while.'),
        'warning',
        'slowNetworkWarning'
      );
    } else if (
      this.#running &&
      this.#lastStatusKey === 'slowNetworkWarning' &&
      avgMBs >= 1.2
    ) {
      this.setStatus('', 'info', null);
    }
  }

  /* ================= Live HiDPI Canvas Chart ================= */

  resizeCanvas() {
    const wrap = this.speedChart.parentElement;
    if (!wrap) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(100, wrap.clientWidth);
    const height = Math.max(100, wrap.clientHeight);
    this.speedChart.width = Math.floor(width * dpr);
    this.speedChart.height = Math.floor(height * dpr);
    this.chartCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._chartW = width;
    this._chartH = height;
  }

  drawChart() {
    const ctx = this.chartCtx;
    const w = this._chartW || 600;
    const h = this._chartH || 180;
    ctx.clearRect(0, 0, w, h);

    const styles = getComputedStyle(document.documentElement);
    const gridColor = styles.getPropertyValue('--chart-grid').trim() || 'rgba(148,163,184,0.12)';
    const textMuted = styles.getPropertyValue('--text-muted').trim() || '#64748b';
    const dlColor = styles.getPropertyValue('--dl').trim() || '#38bdf8';
    const ulColor = styles.getPropertyValue('--ul').trim() || '#10b981';
    const totalColor = styles.getPropertyValue('--chart-total').trim() || '#e2e8f0';

    const padLeft = 58;
    const padRight = 14;
    const padTop = 14;
    const padBottom = 14;
    const plotW = Math.max(10, w - padLeft - padRight);
    const plotH = Math.max(10, h - padTop - padBottom);

    const unitFactor = this.#unit === 'Mbps' ? 8 : 1;
    let rawMax = 10;
    for (let i = 0; i < this.#historyTotal.length; i++) {
      const val = this.#historyTotal[i] * unitFactor;
      if (val > rawMax) rawMax = val;
    }
    const maxY = rawMax * 1.18;

    // Grid lines + Y labels
    const rows = 4;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= rows; i++) {
      const ratio = i / rows;
      const y = padTop + plotH - ratio * plotH;
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.setLineDash(i === 0 ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();

      ctx.fillStyle = textMuted;
      const labelVal = maxY * ratio;
      ctx.fillText(labelVal >= 100 ? Math.round(labelVal).toString() : labelVal.toFixed(1), padLeft - 8, y);
    }
    ctx.setLineDash([]);

    const count = this.#historyTotal.length;
    if (count < 2) return;

    const xStep = plotW / (DataWaster.CHART_POINTS - 1);
    const startX = padLeft + (DataWaster.CHART_POINTS - count) * xStep;

    const drawSeries = (arr, color, fillAlpha, lineWidth) => {
      ctx.beginPath();
      for (let i = 0; i < arr.length; i++) {
        const x = startX + i * xStep;
        const val = arr[i] * unitFactor;
        const y = padTop + plotH - Math.min(1, val / maxY) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      if (fillAlpha > 0) {
        ctx.lineTo(startX + (arr.length - 1) * xStep, padTop + plotH);
        ctx.lineTo(startX, padTop + plotH);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
        grad.addColorStop(0, this.hexToRgba(color, fillAlpha));
        grad.addColorStop(1, this.hexToRgba(color, 0));
        ctx.fillStyle = grad;
        ctx.fill();
      }
    };

    drawSeries(this.#historyDl, dlColor, 0.24, 2);
    drawSeries(this.#historyUl, ulColor, 0.22, 2);
    if (this.#isDownloadMode && this.#isUploadMode) {
      drawSeries(this.#historyTotal, totalColor, 0, 1.5);
    }
  }

  hexToRgba(color, alpha) {
    if (color.startsWith('rgba') || color.startsWith('rgb')) {
      const nums = color.match(/[\d.]+/g);
      if (nums && nums.length >= 3) {
        return `rgba(${nums[0]}, ${nums[1]}, ${nums[2]}, ${alpha})`;
      }
    }
    const hex = color.replace('#', '');
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return `rgba(56, 189, 248, ${alpha})`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.dataWaster = new DataWaster();
});
