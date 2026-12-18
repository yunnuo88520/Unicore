// Author: yunnuo <ymz@ebox.vip>
// Description: Compile-time omission and server capabilities independently close note navigation and deep links.
import { expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { AppClient, Bootstrap } from '@unicore/sdk';
import { canAccess } from './routes';
import { createWorkspaceRouter, type PageProps } from './router';
import { defaultNavigation } from './navigation';
import { OverviewPage } from './pages/overview';
import { DashboardWidgetRegistry } from './registry';

it('matches note navigation and URL registration to the compiled feature', () => {
 const router=createWorkspaceRouter({history:()=>createMemoryHistory(),shell:()=>null});
 expect(Object.keys(router.routesByPath).includes('/notes')).toBe(__FEATURE_NOTES__);
 expect(defaultNavigation(['user','administrator']).nodes.some(node=>node.route_id==='notes')).toBe(__FEATURE_NOTES__);
 for(const profile of ['web-standalone','desktop'] as const){
  const metadata={profile,capabilities:{database:true,features:{notes:true}}} as unknown as Bootstrap;
  expect(canAccess('notes',metadata)).toBe(__FEATURE_NOTES__);
  metadata.capabilities.features!.notes=false;
  expect(canAccess('notes',metadata)).toBe(false);
 }
 expect(canAccess('notes',undefined)).toBe(false);
});

it.skipIf(__FEATURE_NOTES__).each(['web-platform','web-standalone','desktop'])('retains the framework overview and application widgets without the Notes demo in %s',async profile=>{
 const request=vi.fn();
 // Even stale capability metadata cannot revive a compiled-out demo.
 const metadata={profile,capabilities:{database:true,features:{notes:true}},current_user:profile==='web-platform'?{roles:['user'],permissions:[],operation_ids:['notesOverview','listNotes']}:null} as unknown as Bootstrap;
 const registry=new DashboardWidgetRegistry().register({id:'application-work',render:()=>createElement('p',null,'Application work summary')});
 const props={page:'overview',metadata,registry,client:{notes:{notesOverview:request,listNotes:request}},theme:'light',setTheme:vi.fn(),refresh:vi.fn()} as unknown as PageProps;
 const root=createRootRoute({component:()=>createElement(OverviewPage,props)});
 const router=createRouter({routeTree:root,history:createMemoryHistory({initialEntries:['/']})});
 // The overview may mount runtime status cards, which read snapshots through the workspace query client.
 render(createElement(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false}}})},createElement(RouterProvider,{router})));
 expect(await screen.findByText('Application work summary')).toBeVisible();
 if(profile==='web-platform') expect(screen.getByRole('heading',{name:'我的工作台'})).toBeVisible();
 // The edition entry stays in the sidebar, so a bare local instance has no overview entries at all.
 else expect(screen.queryByRole('heading',{name:'本地工作台'})).toBeNull();
 expect(screen.queryByRole('region',{name:'笔记统计'})).toBeNull();
 expect(screen.queryByRole('heading',{name:'继续工作'})).toBeNull();
 expect(screen.queryByRole('region',{name:'笔记明细'})).toBeNull();
 expect(screen.queryByRole('link',{name:'新建笔记'})).toBeNull();
 expect(request).not.toHaveBeenCalled();
});
