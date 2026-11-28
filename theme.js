const THEME_TOGGLE = document.getElementById('theme-toggle');
const THEME_STORAGE_KEY = 'mayfly-parser-theme';

function setDarkMode(enabled) {
    document.body.classList.toggle('dark-mode', enabled);
    localStorage.setItem(THEME_STORAGE_KEY, enabled ? 'dark' : 'light');
    THEME_TOGGLE.textContent = enabled ? '🔅' : '🌙';
}

THEME_TOGGLE.addEventListener('click', () => {
    const enabled = !document.body.classList.contains('dark-mode');
    setDarkMode(enabled);
});

setDarkMode(localStorage.getItem(THEME_STORAGE_KEY) === 'dark');
