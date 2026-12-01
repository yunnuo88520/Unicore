/** Author: yunnuo <ymz@ebox.vip> */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { AdminWorkspace } from '@unicore/web-ui/admin';
import { DashboardWidgetRegistry } from '@unicore/web-ui';
import { HttpTransport } from '@unicore/sdk';
import '@unicore/theme/styles.css';
const client = new HttpTransport('', globalThis.fetch.bind(globalThis), 'administrator');
const registry = new DashboardWidgetRegistry();
createRoot(document.getElementById('root')!).render(<React.StrictMode><AdminWorkspace client={client} registry={registry} /></React.StrictMode>);
