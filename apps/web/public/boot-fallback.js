// Author: yunnuo <ymz@ebox.vip>
// Description: Sync boot splash theme, accent preset and locale from stored device preferences and reveal the slow-load reload control.
{
  const root = document.getElementById('boot');
  if (root) {
    let pref = {};
    try {
      pref = JSON.parse(localStorage.getItem('unicore.preferences.v1') || '{}') || {};
    } catch { /* Private browsing may deny storage. */ }
    if (pref.theme === 'dark' || pref.theme === 'light') {
      root.setAttribute('data-boot-theme', pref.theme);
    }
    if (typeof pref.preset === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(pref.preset)) {
      root.setAttribute('data-boot-preset', pref.preset);
    }
    const lang = typeof pref.locale === 'string' && pref.locale ? pref.locale : (navigator.language || 'zh-CN');
    const en = !/^zh\b/i.test(lang);
    const hint = document.getElementById('boot-hint');
    if (hint) hint.textContent = en ? 'Loading…' : '正在加载…';
    const slow = document.getElementById('boot-slow');
    if (slow) {
      const label = slow.querySelector('span');
      const button = slow.querySelector('button');
      if (label) label.textContent = en ? 'Taking longer than expected' : '加载时间较长';
      if (button) {
        button.textContent = en ? 'Reload' : '重新加载';
        button.addEventListener('click', () => window.location.reload());
      }
      setTimeout(() => {
        if (slow.isConnected) slow.classList.add('boot-show');
      }, 8000);
    }
  }
}
