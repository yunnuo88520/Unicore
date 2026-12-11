// Author: yunnuo <ymz@ebox.vip>
// Description: Role display resolution shared by user listings and account menus: default builtin labels localize, renamed roles show the catalogue name, unknown ids fall back to themselves.
import { defineMessages, t } from './i18n';

const builtinRoleLabels = defineMessages({ user: '用户', superAdmin: '超级管理员' });

// Localize the seeded user name only; an explicitly renamed user role keeps
// its catalogue name across locales, just like a custom role.
export function roleDisplayName(roleId: string, roleNames?: readonly string[] | null, index?: number): string {
  if (roleId === 'super_admin') return t(builtinRoleLabels.superAdmin);
  const fromCatalogue = index !== undefined ? roleNames?.[index] : undefined;
  if (roleId === 'user' && (!fromCatalogue || fromCatalogue === 'user' || fromCatalogue === builtinRoleLabels.user)) return t(builtinRoleLabels.user);
  return fromCatalogue && fromCatalogue !== roleId ? fromCatalogue : roleId;
}

// Catalogue rows and option chips share the same builtin/custom name rules.
export function roleDisplayLabel(role: { id: string; name: string }): string {
  return roleDisplayName(role.id, [role.name], 0);
}

// One label per role id in payload order; ids map through the parallel name
// list so deleted catalogue rows degrade to the raw id instead of vanishing.
export function roleDisplayLabels(roles: readonly string[], roleNames?: readonly string[] | null): string[] {
  return roles.map((roleId, index) => roleDisplayName(roleId, roleNames, index));
}
