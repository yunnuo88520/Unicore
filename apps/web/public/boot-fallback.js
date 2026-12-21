// Author: yunnuo <ymz@ebox.vip>
// Description: Sync boot splash theme and accent preset from stored device preferences and reveal the slow-load reload control.
// Labels stay in the bilingual HTML: the fallback cannot load the i18n bundle.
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
    const slow = document.getElementById('boot-slow');
    if (slow) {
      slow.querySelector('button')?.addEventListener('click', () => window.location.reload());
      setTimeout(() => {
        if (slow.isConnected && !root.classList.contains('boot-out')) slow.classList.add('boot-show');
      }, 8000);
    }
  }
}
