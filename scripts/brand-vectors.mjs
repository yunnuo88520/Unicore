// Author: yunnuo <ymz@ebox.vip>
// Description: Render vector artwork without requiring the native rasterizer at project creation.
export function brandVectors(theme, identity) {
  const mark = (background) => `<!-- Author: yunnuo <ymz@ebox.vip> -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${identity.viewBox}"><rect width="64" height="64" rx="17" fill="${background}"/><path d="${identity.uPath}" fill="white"/><path d="${identity.corePath}" fill="white"/></svg>\n`;
  function wordmark() {
    const escapedName=theme.brand.name.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const wordmarkWidth=96+theme.brand.name.length*27;
    return `<!-- Author: yunnuo <ymz@ebox.vip> -->\n<svg xmlns="http://www.w3.org/2000/svg" width="${wordmarkWidth}" height="80" viewBox="0 0 ${wordmarkWidth} 80"><style>text{fill:${theme.light.text}}@media(prefers-color-scheme:dark){text{fill:${theme.dark.text}}}</style><g transform="translate(0 8)">${mark(theme.brand.accent).match(/<rect[\s\S]*<\/svg>/)[0].replace('</svg>','')}</g><text x="82" y="54" font-size="43" font-weight="650" font-family="Arial,sans-serif" letter-spacing="-1.5">${escapedName}<tspan fill="${theme.brand.accent}">.</tspan></text></svg>\n`;
  }
  return { mark, wordmark: wordmark() };
}
