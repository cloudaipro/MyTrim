const webExt = globalThis.browser ?? globalThis.chrome;
const service = document.querySelector('#service');
const controls = document.querySelector('fieldset');
const inputs = controls.querySelectorAll('input');
const genre = document.querySelector('#genre');
const error = document.querySelector('#error');
const settings = {};

function detectService(url) {
  const host = url ? new URL(url).hostname : '';
  if (/(^|\.)(primevideo\.com|amazon\.[a-z.]+)$/.test(host)) return 'prime';
  if (/(^|\.)disneyplus\.com$/.test(host)) return 'disney';
  if (/(^|\.)(hbo)?max\.com$/.test(host)) return 'max';
  return 'netflix';
}

function renderThreshold(input) {
  const value = input.valueAsNumber;
  const score = input.name === 'minImdb' ? value.toFixed(1) : `${value}%`;
  const label = value === 0 ? '關閉' : score;
  input.nextElementSibling.value = label;
  input.setAttribute('aria-valuetext', label);
  input.style.setProperty('--progress', `${value / input.max * 100}%`);
}

function renderService() {
  const values = settings[service.value] || {};
  for (const input of inputs) {
    if (input.type === 'checkbox') {
      input.checked = values[input.name] ?? input.defaultChecked;
    } else {
      input.value = values[input.name] ?? input.defaultValue;
      renderThreshold(input);
    }
  }
  genre.parentElement.hidden = service.value !== 'netflix';
}

async function save() {
  const key = service.value;
  const values = { ...settings[key] };
  for (const input of inputs) {
    values[input.name] = input.type === 'checkbox' ? input.checked : input.valueAsNumber;
  }
  settings[key] = values;
  try {
    await webExt.storage.local.set({ [key]: values });
    error.textContent = '';
  } catch {
    error.textContent = '儲存失敗，請重新開啟 MyTrim 再試一次。';
  }
}

service.addEventListener('change', renderService);
controls.addEventListener('input', event => {
  if (event.target.type === 'range') renderThreshold(event.target);
});
controls.addEventListener('change', event => {
  if (event.target.matches('input')) save();
});
document.querySelector('#reset').addEventListener('click', () => {
  for (const input of controls.querySelectorAll('input[type=range]')) {
    input.value = 0;
    renderThreshold(input);
  }
  save();
});
genre.addEventListener('change', () => {
  if (!genre.value) return;
  webExt.tabs.create({ url: `https://www.netflix.com/browse/genre/${genre.value}` });
  genre.value = '';
});

async function init() {
  const services = Array.from(service.options, option => option.value);
  const [saved, tabs] = await Promise.all([
    webExt.storage.local.get(services),
    webExt.tabs.query({ active: true, currentWindow: true }).catch(() => []),
  ]);
  Object.assign(settings, saved);
  service.value = detectService(tabs[0]?.url);
  renderService();
  controls.disabled = service.disabled = false;
}

// Safari grants access to streaming pages and rating providers separately.
async function configureSafariAccess() {
  if (!webExt.runtime.getURL('/').startsWith('safari-web-extension:')) return;
  const button = document.querySelector('#grant');
  const access = { origins: webExt.runtime.getManifest().host_permissions };
  button.addEventListener('click', async () => {
    try {
      if (await webExt.permissions.request(access)) {
        button.hidden = true;
        error.textContent = '已取得權限，請重新整理串流網站。';
        return;
      }
    } catch {
      // Safari can also manage access directly from Extensions settings.
    }
    error.textContent = '請到 Safari 的延伸功能設定中允許存取評分網站。';
  });
  button.hidden = await webExt.permissions.contains(access);
}

configureSafariAccess().catch(() => {
  document.querySelector('#grant').hidden = false;
});

init().catch(() => {
  error.textContent = '無法載入設定，請重新開啟 MyTrim。';
});
