/* Figma 1842:19167 / 19030 / 19365. Preferences simulate device storage. */
(function () {
  // Retain the completed assistant UI for a future coordinated release.
  var STABILITY_ASSISTANT_UI_ENABLED = false;
  var root = document.getElementById('demo');
  var storageKey = 'v3-pro-device-settings';
  var defaults = { leakAlerts: true, adaptive: true, brightness: 50, name: 'V3 Pro' };
  var preferences = Object.assign({}, defaults);
  try { Object.assign(preferences, JSON.parse(localStorage.getItem(storageKey) || '{}')); } catch (_) {}
  // Separate the simulated device's saved state from App presentation preferences.
  var deviceStorageKey = 'v3-pro-device-leak-detection';
  var deviceLeakEnabled = defaults.leakAlerts;
  var reportedLeakEnabled = null;
  var leakSettingPending = false;
  var deviceLanguageStorageKey = 'v3-pro-device-language';
  // First-release regional coverage, with shared English shown once.
  // Demo codes identify picker options. Device protocol identifiers are separate.
  // Follow the reference iPhone picker order for the supported options.
  var deviceLanguages = [
    {code:'en', label:'English'},
    {code:'zh-CN', label:'简体中文'},
    {code:'zh-TW', label:'繁體中文'},
    {code:'ja', label:'日本語'},
    {code:'es', label:'Español'},
    {code:'fr', label:'Français'},
    {code:'de', label:'Deutsch'},
    {code:'ru', label:'Русский'},
    {code:'pt', label:'Português'},
    {code:'it', label:'Italiano'},
    {code:'nl', label:'Nederlands'},
    {code:'nl-BE', label:'Nederlands (België)'},
    {code:'ar', label:'العربية'},
    {code:'th', label:'ไทย'},
    {code:'sv', label:'Svenska'},
    {code:'da', label:'Dansk'},
    {code:'no', label:'Norsk bokmål'},
    {code:'pl', label:'Polski'},
    {code:'fi', label:'Suomi'},
    {code:'id', label:'Bahasa Indonesia'},
    {code:'cs', label:'Čeština'},
    {code:'ms', label:'Bahasa Melayu'},
    {code:'vi', label:'Tiếng Việt'},
    {code:'fil', label:'Filipino'},
    {code:'kk', label:'Қазақ тілі'},
    {code:'uz', label:'Oʻzbekcha'}
  ];
  var deviceLanguage = 'en';
  var deviceLanguagePending = false;
  var languageFlow = {stage:'idle', target:null, route:null, progress:0};
  var languageFlowToken = 0;
  var languageStages = [
    'direct-loading','direct-success','direct-failed',
    'ota-confirm','ota-downloading','ota-download-complete','ota-installing',
    'ota-success','ota-download-failed','ota-install-failed'
  ];
  function languageOption(code) { return deviceLanguages.find(function (item) { return item.code === code; }); }
  function languageLabel(code) { var option = languageOption(code || deviceLanguage); return option ? option.label : deviceLanguage; }
  try {
    var savedDeviceLanguage = localStorage.getItem(deviceLanguageStorageKey);
    if (languageOption(savedDeviceLanguage)) deviceLanguage = savedDeviceLanguage;
  } catch (_) {}
  try {
    var savedDeviceState = JSON.parse(localStorage.getItem(deviceStorageKey) || 'null');
    deviceLeakEnabled = typeof savedDeviceState === 'boolean' ? savedDeviceState : preferences.leakAlerts !== false;
  } catch (_) {}
  delete preferences.leakAlerts;
  delete preferences.nightAuto;
  preferences.brightness = Math.max(5, Math.min(80, Number(preferences.brightness) || 50));
  var returnPage = 'control';
  var dialog = null;
  var asset = './assets/settings-figma/';
  function escapeText(value) { return String(value).replace(/[&<>"']/g, function (c) { return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }
  function enabled() { return reportedLeakEnabled === true; }
  function save() { try { localStorage.setItem(storageKey, JSON.stringify(preferences)); } catch (_) {} }
  function connected() { return state.connected !== false && state.bluetoothConnected !== false && !state.air2Offline && new URLSearchParams(location.search).get('device-connected') !== '0'; }
  var toastTimer;
  function toast(message) {
    if (message === 'Device locked. Please unlock it on the device.' && window.V3ProTravelLock) { window.V3ProTravelLock.showBlocked(); return; }
    var previous = root.querySelector('.ds-command-toast');
    if (previous) previous.remove();
    var notice = document.createElement('div');
    notice.className = 'ds-command-toast'; notice.setAttribute('role', 'status'); notice.textContent = message;
    root.appendChild(notice); clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { notice.remove(); }, 2600);
  }
  function commandBlockReason() {
    if (!connected()) return 'Device not connected.';
    if (window.V3ProTravelLock ? window.V3ProTravelLock.isLocked() : (state.travelLocked || new URLSearchParams(location.search).get('travel-lock') === '1')) return 'Device locked. Please unlock it on the device.';
    return '';
  }
  function canExecute(notify) { var reason = commandBlockReason(); if (reason && notify !== false) toast(reason); return !reason; }
  var commandResponder = function () { return new URLSearchParams(location.search).get('command-result') || 'success'; };
  function submit(apply, rollback) {
    var initialReason = commandBlockReason();
    if (initialReason) { if (rollback) rollback(); toast(initialReason); return Promise.resolve(false); }
    return Promise.resolve().then(commandResponder).then(function (result) {
      var reason = commandBlockReason();
      if (!reason && result !== 'success' && result !== true) reason = result === 'timeout' ? 'The request timed out. Please try again.' : 'Unable to complete the action. Please try again.';
      if (reason) { if (rollback) rollback(); toast(reason); return false; }
      apply(); return true;
    }).catch(function () { if (rollback) rollback(); toast('Unable to complete the action. Please try again.'); return false; });
  }
  function publishAdaptive() {
    state.v3ProCapabilities = state.v3ProCapabilities || {};
    state.v3ProCapabilities.adaptiveBrightness = !!preferences.adaptive;
    state.v3ProCapabilities.screenBrightness = preferences.brightness;
  }
  function publishDeviceLanguage() {
    state.v3ProCapabilities = state.v3ProCapabilities || {};
    state.v3ProCapabilities.deviceLanguage = deviceLanguage;
  }
  function reportBrightness(value) {
    if (typeof value.adaptive === 'boolean') preferences.adaptive = value.adaptive;
    if (Number.isFinite(value.brightness)) preferences.brightness = Math.max(5, Math.min(80, value.brightness));
    publishAdaptive(); save();
    if (!render(true)) { if (window.V3ProCapabilities) window.V3ProCapabilities.enforce(); }
    return true;
  }
  function setAdaptive(on) { return submit(function () { reportBrightness({adaptive:!!on}); }); }
  function setBrightness(value) {
    return submit(function () { reportBrightness({brightness:Math.round(Number(value))}); }, function () { render(true); });
  }
  publishAdaptive();
  publishDeviceLanguage();
  function pump(size) { return '<span class="ds-pump ds-pump-' + size + '"><img src="' + asset + 'pump.png" alt="V3 Pro pump"></span>'; }
  function toggle(key, label) { return '<button class="ds-switch" role="switch" aria-label="' + label + '" aria-checked="' + (key === 'leakAlerts' ? enabled() : !!preferences[key]) + '" data-settings-toggle="' + key + '" ' + (leakSettingPending && key === 'leakAlerts' ? 'disabled' : '') + ' aria-disabled="' + !connected() + '"' + '><span></span></button>'; }
  function chrome(title) {
    return '<div class="ds-status"><span>7:41</span><span><img src="./assets/figma-v2/status-cellular.svg" alt=""><img src="./assets/figma-v2/status-wifi.svg" alt=""><img src="./assets/figma-v2/status-battery.svg" alt=""></span></div>' +
      '<header class="ds-toolbar"><button class="ds-back" data-settings-action="back" aria-label="Back"><img src="' + asset + 'back.svg" alt=""></button><h1>' + (title || 'Setting') + '</h1></header>';
  }
  function chevron() { return '<img class="ds-chevron" src="' + asset + 'chevron.svg" alt="">'; }
  function leakAlertCard() {
    return '<div class="ds-card ds-leak"><div class="ds-setting-row"><div><b>Leak Detection</b><p>Receive air leak alerts and fit guidance.</p></div>' + toggle('leakAlerts', 'Leak Detection') + '</div></div>';
  }
  function settings() {
    return '<main class="ds-content">' +
      '<button class="ds-device ds-card" data-settings-action="info">' + pump('small') + '<span class="ds-device-copy"><b>' + escapeText(preferences.name) + '</b><span class="ds-battery"><img src="' + asset + 'battery-80.svg" alt="Battery 80 percent"></span></span>' + chevron() + '</button>' +
      '<section class="ds-group"><h2>Device Features</h2>' +
      (STABILITY_ASSISTANT_UI_ENABLED ? leakAlertCard() : '') +
      '<div class="ds-card ds-controls"><div class="ds-brightness"><label for="ds-brightness">Screen/Button Brightness</label><output for="ds-brightness">' + preferences.brightness + '%</output><input id="ds-brightness" type="range" min="5" max="80" step="1" aria-label="Screen/Button Brightness" value="' + preferences.brightness + '" style="--ds-progress:' + ((preferences.brightness - 5) / 75 * 100) + '%" aria-disabled="' + !connected() + '" ' + '></div>' +
      '<div class="ds-setting-row"><div><b>Adaptive Brightness</b>' + (!preferences.adaptive ? '<p>Automatically adjusts screen, button, and night light brightness based on ambient light.</p>' : '') + '</div>' + toggle('adaptive', 'Adaptive Brightness') + '</div>' +
      '</div></section>' +
      '<section class="ds-group"><h2>General Settings</h2><div class="ds-card ds-general"><button data-settings-action="language"><b>Device Language</b><span>' + escapeText(languageLabel()) + chevron() + '</span></button><button data-settings-action="firmware"><b>Firmware Upgrade</b><span>New <i></i>' + chevron() + '</span></button><button data-settings-action="restore"><b>Restore Factory</b>' + chevron() + '</button></div></section>' +
      '<button class="ds-delete ds-card" data-settings-action="delete">Delete</button></main>';
  }
  function deviceLanguagePage() {
    var systemLocale = navigator.language || 'en';
    var displayNames = new Intl.DisplayNames([systemLocale, 'en'], {type:'language', languageDisplay:'standard'});
    return '<main class="ds-language-content"><p class="ds-language-note">This changes the device language only. Your app language stays the same.</p><div class="ds-card ds-language-list" role="radiogroup" aria-label="Device language">' + deviceLanguages.map(function (item) {
      var selected = item.code === deviceLanguage;
      var languageTag = {'zh-CN':'zh-Hans', 'zh-TW':'zh-Hant', no:'nb'}[item.code] || item.code;
      return '<button type="button" role="radio" aria-checked="' + selected + '" data-device-language="' + item.code + '" ' + (deviceLanguagePending ? 'disabled' : '') + '>' +
        '<span class="ds-language-label"><span lang="' + languageTag + '" dir="auto">' + escapeText(item.label) + '</span>' +
        '<span class="ds-language-translation" lang="' + escapeText(systemLocale) + '" dir="auto">' + escapeText(displayNames.of(languageTag)) + '</span></span>' +
        (selected ? '<span class="ds-language-check" aria-hidden="true">✓</span>' : '') + '</button>';
    }).join('') + '</div></main>';
  }
  function languageResultIcon(success) {
    return '<div class="ds-language-result-icon ' + (success ? 'is-success' : 'is-failed') + '" aria-hidden="true">' + (success ? '✓' : '!') + '</div>';
  }
  function languageProgress() {
    return '<div class="ds-language-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + languageFlow.progress + '" style="--language-progress:' + languageFlow.progress + '"><div><strong>' + languageFlow.progress + '</strong><span>%</span></div></div>';
  }
  function languageFlowActions(primary, secondary) {
    return '<div class="ds-language-actions"><button class="is-primary" data-settings-action="' + primary.action + '">' + primary.label + '</button>' + (secondary ? '<button data-settings-action="' + secondary.action + '">' + secondary.label + '</button>' : '') + '</div>';
  }
  function deviceLanguageFlowPage() {
    var stage = languageFlow.stage;
    var target = languageLabel(languageFlow.target || deviceLanguage);
    var current = languageLabel(deviceLanguage);
    if (stage === 'direct-loading') {
      return '<main class="ds-language-flow"><div class="ds-language-spinner" role="progressbar" aria-label="Changing language"></div><h2>Changing language…</h2><p>Waiting for the device to confirm.</p></main>';
    }
    if (stage === 'direct-success' || stage === 'direct-failed') {
      var success = stage === 'direct-success';
      return '<main class="ds-language-flow">' + languageResultIcon(success) + '<h2>' + (success ? 'Language changed successfully' : 'Language change failed') + '</h2><p>' + (success ? escapeText(target) + ' is now your device language.' : 'The device is still using ' + escapeText(current) + '.') + '</p></main>' + languageFlowActions({action:'language-result-done',label:'Got it'});
    }
    if (stage === 'ota-confirm') {
      return '<main class="ds-language-flow ds-language-confirm">' + languageResultIcon(true).replace('✓','↓') + '<h2>Download ' + escapeText(target) + '?</h2><p>This language pack needs to be downloaded to your device before use.</p></main>' + languageFlowActions({action:'language-ota-start',label:'Download'},{action:'language-ota-cancel',label:'Cancel'});
    }
    if (stage === 'ota-download-failed' || stage === 'ota-install-failed') {
      var downloadFailed = stage === 'ota-download-failed';
      return '<main class="ds-language-flow">' + languageResultIcon(false) + '<h2>' + (downloadFailed ? 'Download failed' : 'Installation failed') + '</h2><p>' + (downloadFailed ? 'Check the connection and try again.' : 'The device is still using ' + escapeText(current) + '.') + '</p></main>' + languageFlowActions({action:'language-ota-start',label:'Retry'},{action:'language-ota-cancel',label:'Cancel'});
    }
    var complete = stage === 'ota-download-complete';
    var installing = stage === 'ota-installing';
    var succeeded = stage === 'ota-success';
    if (succeeded) {
      return '<main class="ds-language-flow">' + languageResultIcon(true) + '<h2>Language changed successfully</h2><p>' + escapeText(target) + ' is now your device language.</p></main>' + languageFlowActions({action:'language-result-done',label:'Got it'});
    }
    return '<main class="ds-language-flow">' + languageProgress() + '<h2>' + (complete ? 'Download complete' : installing ? 'Installing…' : 'Downloading…') + '</h2><p class="ds-language-target">' + escapeText(target) + '</p><div class="ds-language-ota-note">Keep the device powered on and near your phone.<br>Keep Bluetooth connected and the app open.</div></main>';
  }
  function infoRow(label, value, copy) { return '<div class="ds-info-row"><b>' + label + '</b><span>' + escapeText(value) + (copy ? '<button aria-label="Copy ' + label + '" data-settings-copy="' + escapeText(value) + '"><img src="' + asset + 'copy.svg" alt=""></button>' : '') + '</span></div>'; }
  function deviceInfo() {
    return '<main class="ds-info-content"><div class="ds-device-hero">' + pump('large') + '<button class="ds-rename" data-settings-action="rename"><b>' + escapeText(preferences.name) + '</b><img src="' + asset + 'edit.svg" alt="Edit device name"></button></div>' +
      '<div class="ds-card ds-info-card">' + infoRow('Model', 'V3 Pro') + infoRow('SN', 'SN- DAC1101FDF49', true) + infoRow('MAC', 'SN- DAC1101FDF49', true) + infoRow('Firmware Version', '46') + '</div></main>';
  }
  function modal() {
    if (!dialog) return '';
    var title = dialog === 'restore' ? 'Restore Factory Settings?' : dialog === 'delete' ? 'Remove This Device?' : dialog === 'rename' ? 'Device Name' : 'Firmware Upgrade';
    var copy = dialog === 'restore' ? 'This will reset your device settings to their defaults.' : dialog === 'delete' ? 'Remove this device from the demo?' : dialog === 'firmware' ? 'Your demo is up to date.' : '';
    return '<div class="ds-dialog-backdrop"><section class="ds-dialog" role="dialog" aria-modal="true" aria-label="' + title + '"><h2>' + title + '</h2>' + (copy ? '<p>' + copy + '</p>' : '') + (dialog === 'rename' ? '<input data-settings-name maxlength="32" aria-label="Device name" value="' + escapeText(preferences.name) + '">' : '') + '<button data-settings-action="dialog-confirm">' + (dialog === 'rename' ? 'Save' : dialog === 'firmware' ? 'Done' : 'Confirm') + '</button>' + (dialog !== 'firmware' ? '<button data-settings-action="dialog-cancel">Cancel</button>' : '') + '</section></div>';
  }
  function render(force) {
    if (['settings','device-info','device-language','device-language-flow'].indexOf(state.page) < 0) return false;
    if (!force && root.querySelector('.ds-page')) return true;
    var scroll = root.querySelector('.ds-content');
    var top = scroll ? scroll.scrollTop : 0;
    var content = state.page === 'settings' ? settings() : state.page === 'device-language' ? deviceLanguagePage() : state.page === 'device-language-flow' ? deviceLanguageFlowPage() : deviceInfo();
    var flowPage = state.page === 'device-language-flow';
    var heading = flowPage && languageFlow.route === 'ota' ? 'Language Pack Update' : flowPage || state.page === 'device-language' ? 'Device Language' : 'Setting';
    var languageDemo = state.page === 'device-language' || flowPage;
    var toolbar = chrome(heading);
    if (languageDemo) installLanguageTriggers();
    if (flowPage) toolbar = toolbar.replace('<button class="ds-back" data-settings-action="back" aria-label="Back"><img src="' + asset + 'back.svg" alt=""></button>', '');
    root.innerHTML = '<section class="v4 ds-page" data-language-demo="' + languageDemo + '">' + toolbar + content + '<i class="ds-home-indicator"></i>' + modal() + '</section>';
    scroll = root.querySelector('.ds-content'); if (scroll) scroll.scrollTop = top;
    return true;
  }
  function reportLeakState(on) {
    if (typeof on !== 'boolean') return false;
    deviceLeakEnabled = on;
    reportedLeakEnabled = on;
    try { localStorage.setItem(deviceStorageKey, JSON.stringify(on)); } catch (_) {}
    if (!on && window.V3ProLeakFlow) {
      var f = window.V3ProLeakFlow.state();
      if (['guide','complete','rechecking','unresolved_confirm'].indexOf(f.stage) >= 0) {
        f.stage = 'guide_closed'; f.backgroundMonitoring = false;
      }
    }
    if (!render(true)) window.v4View();
    return true;
  }
  function setLeakAlerts(on) {
    if (leakSettingPending || !canExecute()) return Promise.resolve(false);
    leakSettingPending = true;
    render(true);
    // Mock a device command acknowledgement/report. UI changes only on that report.
    return submit(function () { leakSettingPending = false; reportLeakState(!!on); }, function () { leakSettingPending = false; render(true); });
  }
  function refreshDeviceState() {
    if (!connected()) return;
    try {
      var savedLanguage = localStorage.getItem(deviceLanguageStorageKey);
      if (languageOption(savedLanguage)) deviceLanguage = savedLanguage;
    } catch (_) {}
    publishDeviceLanguage();
    try {
      var saved = JSON.parse(localStorage.getItem(deviceStorageKey) || 'null');
      if (typeof saved === 'boolean') deviceLeakEnabled = saved;
    } catch (_) {}
    reportLeakState(deviceLeakEnabled);
  }
  function reportDeviceLanguage(code) {
    if (!languageOption(code)) return false;
    deviceLanguage = code;
    try { localStorage.setItem(deviceLanguageStorageKey, code); } catch (_) {}
    publishDeviceLanguage();
    if (!render(true)) window.v4View();
    return true;
  }
  function languageSimulation() {
    var params = new URLSearchParams(location.search);
    return {
      package: params.get('language-package') === 'ota' ? 'ota' : 'available',
      result: params.get('language-result') || 'success'
    };
  }
  function languageWait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }
  function resetLanguageFlow() {
    languageFlowToken += 1;
    languageFlow = {stage:'idle', target:null, route:null, progress:0};
    deviceLanguagePending = false;
  }
  function finishDirectLanguageChange(token) {
    if (token !== languageFlowToken) return false;
    var simulation = languageSimulation();
    var succeeded = connected() && simulation.result === 'success';
    if (succeeded) reportDeviceLanguage(languageFlow.target);
    languageFlow.stage = succeeded ? 'direct-success' : 'direct-failed';
    languageFlow.progress = succeeded ? 100 : 0;
    deviceLanguagePending = false;
    render(true);
    return succeeded;
  }
  function runLanguageDownload(token) {
    if (token !== languageFlowToken) return Promise.resolve(false);
    languageFlow.stage = 'ota-downloading'; languageFlow.progress = 0;
    deviceLanguagePending = true; state.page = 'device-language-flow'; render(true);
    var chain = Promise.resolve();
    [24,58,86,100].forEach(function (progress) {
      chain = chain.then(function () {
        return languageWait(420).then(function () {
          if (token !== languageFlowToken) return false;
          if (!connected() || (languageSimulation().result === 'download-failed' && progress >= 58)) {
            languageFlow.stage = 'ota-download-failed'; deviceLanguagePending = false; render(true);
            return false;
          }
          languageFlow.progress = progress; render(true); return true;
        });
      });
    });
    return chain.then(function (ok) {
      if (!ok || token !== languageFlowToken || languageFlow.stage === 'ota-download-failed') return false;
      languageFlow.stage = 'ota-download-complete'; languageFlow.progress = 100; render(true);
      return languageWait(650).then(function () {
        if (token !== languageFlowToken) return false;
        return runLanguageInstall(token);
      });
    });
  }
  function runLanguageInstall(token) {
    if (token !== languageFlowToken) return Promise.resolve(false);
    languageFlow.stage = 'ota-installing'; languageFlow.progress = 0;
    deviceLanguagePending = true; state.page = 'device-language-flow'; render(true);
    var chain = Promise.resolve();
    [32,64,100].forEach(function (progress) {
      chain = chain.then(function () {
        return languageWait(460).then(function () {
          if (token !== languageFlowToken) return false;
          if (!connected() || (languageSimulation().result === 'install-failed' && progress >= 64)) {
            languageFlow.stage = 'ota-install-failed'; deviceLanguagePending = false; render(true);
            return false;
          }
          languageFlow.progress = progress; render(true); return true;
        });
      });
    });
    return chain.then(function (ok) {
      if (!ok || token !== languageFlowToken || languageFlow.stage === 'ota-install-failed') return false;
      reportDeviceLanguage(languageFlow.target);
      languageFlow.stage = 'ota-success'; languageFlow.progress = 100;
      deviceLanguagePending = false; state.page = 'device-language-flow'; render(true);
      return true;
    });
  }
  function startLanguageOta() {
    if (languageFlow.stage === 'ota-confirm' || languageFlow.stage === 'ota-download-failed') {
      return runLanguageDownload(languageFlowToken);
    }
    if (languageFlow.stage === 'ota-install-failed') return runLanguageInstall(languageFlowToken);
    return Promise.resolve(false);
  }
  function cancelLanguageOta() {
    resetLanguageFlow(); state.page = 'device-language'; render(true); return true;
  }
  function acknowledgeLanguageResult() {
    resetLanguageFlow(); state.page = 'settings'; refreshDeviceState(); render(true); return true;
  }
  function setDeviceLanguage(code) {
    if (!languageOption(code) || deviceLanguagePending) return Promise.resolve(false);
    if (code === deviceLanguage) return Promise.resolve(true);
    var initialReason = commandBlockReason();
    if (initialReason) { toast(initialReason); return Promise.resolve(false); }
    var simulation = languageSimulation();
    var token = ++languageFlowToken;
    languageFlow = {stage:simulation.package === 'ota' ? 'ota-confirm' : 'direct-loading', target:code, route:simulation.package, progress:0};
    deviceLanguagePending = true;
    state.page = 'device-language-flow'; render(true);
    if (simulation.package === 'ota') return Promise.resolve(true);
    return languageWait(900).then(function () { return finishDirectLanguageChange(token); });
  }
  function install() {
    var baseView = window.v4View;
    window.v4View = v4View = function () { if (!render(false)) return baseView.apply(this, arguments); };
    window.view = window.v4View;
    document.addEventListener('click', function (event) {
      var el = event.target.closest('button'); if (!el || !root.contains(el)) return;
      var settingsGear = el.matches('.v4-control .v4-top > button:last-child') || (state.page === 'home' && /setting/i.test(el.innerHTML));
      var action = el.getAttribute('data-settings-action');
      var key = el.getAttribute('data-settings-toggle');
      var copy = el.getAttribute('data-settings-copy');
      var languageCode = el.getAttribute('data-device-language');
      if (!settingsGear && !action && !key && !copy && !languageCode) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (settingsGear) { returnPage = state.page; state.page = 'settings'; dialog = null; refreshDeviceState(); render(true); return; }
      if (languageCode) { setDeviceLanguage(languageCode); return; }
      if (key) {
        if (!canExecute()) return;
        if (key === 'leakAlerts') setLeakAlerts(!enabled());
        else if (key === 'adaptive') setAdaptive(!preferences.adaptive);
        return;
      }
      if (copy) { if (navigator.clipboard) navigator.clipboard.writeText(copy).then(function () { el.setAttribute('aria-label', 'Copied'); }).catch(function () {}); return; }
      if (action === 'back') {
        state.page = state.page === 'device-info' || state.page === 'device-language' ? 'settings' : returnPage;
        dialog = null; if (!render(true)) window.v4View();
      } else if (action === 'info') { state.page = 'device-info'; render(true); }
      else if (action === 'language') { state.page = 'device-language'; refreshDeviceState(); render(true); }
      else if (action === 'language-result-done') { acknowledgeLanguageResult(); }
      else if (action === 'language-ota-start') { startLanguageOta(); }
      else if (action === 'language-ota-cancel') { cancelLanguageOta(); }
      else if (action === 'dialog-cancel') { dialog = null; render(true); }
      else if (action === 'dialog-confirm') {
        if (dialog === 'rename') { var input = root.querySelector('[data-settings-name]'); preferences.name = input.value.trim() || 'V3 Pro'; save(); }
        if (dialog === 'restore') { submit(function () { preferences = Object.assign({}, defaults); delete preferences.leakAlerts; publishAdaptive(); save(); reportLeakState(defaults.leakAlerts); }); }
        if (dialog === 'delete') {
          if (typeof window.resetV3ProSideOpenNotice === 'function') window.resetV3ProSideOpenNotice();
          state.page = 'device';
        }
        dialog = null; if (!render(true)) window.v4View();
      } else { dialog = action; render(true); }
    }, true);
    document.addEventListener('input', function (event) {
      if (event.target.id !== 'ds-brightness') return;
      var value = Number(event.target.value);
      if (!canExecute(false)) { event.target.value = preferences.brightness; return; }
      event.target.style.setProperty('--ds-progress', ((value - 5) / 75 * 100) + '%');
      var output = root.querySelector('output[for="ds-brightness"]');
      if (output) output.textContent = value + '%';
    });
    document.addEventListener('change', function (event) {
      if (event.target.id === 'ds-brightness') setBrightness(event.target.value);
    });
    document.addEventListener('click', function (event) {
      if (event.target.id === 'ds-brightness' && !connected()) { event.preventDefault(); canExecute(); }
    }, true);
  }
  function installLanguageTriggers() {
    var content = document.querySelector('.demo-trigger-content');
    if (!content || content.querySelector('[data-device-language-controls]')) return;
    content.insertAdjacentHTML('afterbegin', '<section class="demo-trigger-group" data-device-language-controls><h3>设备语言</h3><div class="demo-trigger-grid">' +
      '<button type="button" class="demo-trigger-action" data-language-simulation="available-success"><b>已有语言包 · 切换成功</b></button>' +
      '<button type="button" class="demo-trigger-action" data-language-simulation="available-failed"><b>已有语言包 · 切换失败</b></button>' +
      '<button type="button" class="demo-trigger-action is-primary" data-language-simulation="ota-success"><b>无语言包 · OTA 成功</b></button>' +
      '<button type="button" class="demo-trigger-action" data-language-simulation="ota-download-failed"><b>无语言包 · 下载失败</b></button>' +
      '<button type="button" class="demo-trigger-action" data-language-simulation="ota-install-failed"><b>无语言包 · 安装失败</b></button>' +
      '</div><p class="sa-trigger-status" data-device-language-status>选择一种模拟条件，再点选目标语言。</p></section>');
  }
  function configureLanguageSimulation(value) {
    var parts = String(value || '').split('-');
    var packageMode = parts.shift() === 'ota' ? 'ota' : 'available';
    var result = parts.join('-') || 'success';
    var params = new URLSearchParams(location.search);
    params.set('language-package', packageMode); params.set('language-result', result);
    params.set('screen', 'device-language'); params.delete('language-stage');
    history.replaceState(null, '', location.pathname + '?' + params.toString());
    resetLanguageFlow(); state.page = 'device-language'; refreshDeviceState(); render(true);
    var status = document.querySelector('[data-device-language-status]');
    if (status) status.textContent = '已设置：' + (packageMode === 'ota' ? '无目标语言包，走 OTA' : '设备已有目标语言包') + '；请选择目标语言。';
    return true;
  }
  document.addEventListener('click', function (event) {
    var target = event.target;
    if (target.closest && target.closest('.demo-trigger-toggle')) installLanguageTriggers();
    var button = target.closest && target.closest('[data-language-simulation]');
    if (!button) return;
    event.preventDefault(); event.stopImmediatePropagation();
    configureLanguageSimulation(button.getAttribute('data-language-simulation'));
    var host = button.closest('.demo-trigger-root');
    if (host) { host.classList.remove('is-open'); var toggle = host.querySelector('.demo-trigger-toggle'); if (toggle) toggle.setAttribute('aria-expanded','false'); }
  }, true);
  function seedLanguagePreview() {
    var params = new URLSearchParams(location.search);
    var stage = params.get('language-stage');
    if (languageStages.indexOf(stage) < 0) return;
    var target = params.get('language-target');
    if (!languageOption(target)) target = deviceLanguage === 'en' ? 'ja' : 'en';
    languageFlow = {stage:stage, target:target, route:stage.indexOf('ota-') === 0 ? 'ota' : 'available', progress:stage === 'direct-loading' ? 0 : stage.indexOf('downloading') >= 0 ? 58 : stage.indexOf('installing') >= 0 ? 64 : 100};
    if (stage === 'direct-success' || stage === 'ota-success') reportDeviceLanguage(target);
    deviceLanguagePending = ['direct-loading','ota-downloading','ota-download-complete','ota-installing'].indexOf(stage) >= 0;
    state.page = 'device-language-flow'; render(true);
  }
  // Initial connection report comes from the simulated device, not the App default.
  reportedLeakEnabled = deviceLeakEnabled;
  window.V3ProSettings = {
    connected: connected, canExecute: canExecute, submit: submit,
    adaptiveEnabled: function () { return !!preferences.adaptive; },
    setAdaptiveBrightness: setAdaptive, setBrightness: setBrightness, reportBrightness: reportBrightness,
    snapshot: function () { return {adaptive:!!preferences.adaptive, brightness:preferences.brightness, leakAlerts:enabled()}; },
    deviceLanguage: function () { return deviceLanguage; },
    deviceLanguageLabel: function () { return languageLabel(); },
    supportedDeviceLanguages: function () { return deviceLanguages.slice(); },
    setDeviceLanguage: setDeviceLanguage,
    languageFlowState: function () { return Object.assign({}, languageFlow); },
    startLanguageOta: startLanguageOta,
    cancelLanguageOta: cancelLanguageOta,
    acknowledgeLanguageResult: acknowledgeLanguageResult,
    configureLanguageSimulation: configureLanguageSimulation,
    reportDeviceLanguage: reportDeviceLanguage,
    leakAlertsEnabled: enabled,
    setLeakAlerts: setLeakAlerts,
    reportLeakDetection: reportLeakState,
    refreshDeviceState: refreshDeviceState,
    pairNewDevice: function () { return reportLeakState(defaults.leakAlerts); }
  };
  function boot() { install(); installLanguageTriggers(); seedLanguagePreview(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}());
