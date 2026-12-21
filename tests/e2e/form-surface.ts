// Author: yunnuo <ymz@ebox.vip>
// Description: Assert the rendered default surface and independent field outline in both themes.
import { expect, type Locator } from '@playwright/test';

type Theme = 'light' | 'dark';

export async function expectFormSurface(element: Locator, theme: Theme) {
  await expect(element).toBeVisible();
  await expect(element).toHaveCSS('background-color', theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(38, 38, 38)');
}

export async function expectOutlinedFormControl(element: Locator, theme: Theme) {
  await expectFormSurface(element, theme);
  await expect.poll(() => element.evaluate(node => {
    const style = getComputedStyle(node);
    return parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none'
      && style.borderTopColor !== 'rgba(0, 0, 0, 0)' && style.borderTopColor !== style.backgroundColor;
  }), { message: 'The control must have a visible outline, even on a matching surface.' }).toBe(true);
}
