const key = 'briefready:theme:v1';
const root = document.documentElement;
const button = document.getElementById('themeToggle');

function renderThemeChoice() {
  const portfolio = root.dataset.theme !== 'original';
  button.textContent = portfolio ? 'Original look ↺' : 'Portfolio look ↗';
  button.setAttribute('aria-label', `Switch to ${portfolio ? 'original' : 'portfolio'} look`);
  button.setAttribute('aria-pressed', String(portfolio));
  document.querySelector('meta[name="theme-color"]').content = portfolio ? '#f1f2fa' : '#080a08';
}

if (!['portfolio', 'original'].includes(root.dataset.theme)) root.dataset.theme = 'portfolio';
renderThemeChoice();

button.addEventListener('click', () => {
  root.dataset.theme = root.dataset.theme === 'portfolio' ? 'original' : 'portfolio';
  try { localStorage.setItem(key, root.dataset.theme); } catch { /* Keep the switch usable without storage. */ }
  renderThemeChoice();
});
