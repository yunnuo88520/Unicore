/** Author: yunnuo <ymz@ebox.vip>
 * Description: Products extend the dashboard through widget registration.
 */
import type { ReactNode } from 'react';
import type { Bootstrap } from '@unicore/sdk';

export interface DashboardWidget {
  id: string;
  placement?: 'primary' | 'footer';
  /** Set false for a component that already owns its layout or card surface. */
  framed?: boolean;
  render: (metadata: Bootstrap) => ReactNode;
}
export class DashboardWidgetRegistry {
  private widgets = new Map<string, DashboardWidget>();
  readonly standaloneStatus: boolean;
  constructor({ standaloneStatus = true }: { standaloneStatus?: boolean } = {}) {
    this.standaloneStatus = standaloneStatus;
  }
  register(widget: DashboardWidget) {
    if (this.widgets.has(widget.id)) throw new Error(`Duplicate dashboard widget: ${widget.id}`);
    this.widgets.set(widget.id, widget);
    return this;
  }
  entries() { return [...this.widgets.values()]; }
}
