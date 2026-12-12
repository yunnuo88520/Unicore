// Author: yunnuo <ymz@ebox.vip>
// Description: Compact accessible catalog framing, independent of workspace geometry.
import type { ReactNode } from 'react';
import { cn } from '@unicore/ui/cn';
import { defineMessages, t, useLocale } from '../../i18n';
import type { CatalogId } from './catalog';

export const sampleLabels = defineMessages({
  'color': '色彩', 'typography': '排版', 'accordion': '折叠面板',
  'announcement': '公告', 'avatar': '头像', 'breadcrumb': '面包屑',
  'button': '按钮', 'button-group': '按钮组', 'carousel': '轮播',
  'checkbox': '复选框', 'chip': '徽章', 'close-button': '关闭按钮',
  'color-picker': '颜色选择器', 'combobox': '组合框', 'command-palette': '命令面板',
  'context-menu': '上下文菜单', 'counter': '计数器', 'date-calendar': '日期日历',
  'date-picker': '日期选择器', 'divider': '分隔线', 'drawer': '抽屉',
  'dropdown': '下拉菜单', 'file-upload': '文件上传', 'icon-button': '图标按钮',
  'input': '输入框', 'input-otp': '验证码输入', 'link-button': '链接按钮',
  'meter': '测量条', 'modal': '对话框', 'notification': '通知',
  'notification-viewport': '通知队列', 'number-field': '数字输入', 'pagination': '分页',
  'popover': '气泡面板', 'progress': '进度条', 'radio': '单选框',
  'search-field': '搜索框', 'segmented-control': '分段选择', 'select': '选择框',
  'skeleton': '骨架屏', 'slider': '滑块', 'social-button': '社交按钮',
  'spinner': '加载指示器', 'switch': '开关', 'table': '表格',
  'tabs': '选项卡', 'tag-group': '标签组', 'textarea': '多行文本',
  'time-field': '时间输入', 'toast': '轻提示', 'tooltip': '工具提示',
  'tree-view': '树形选择', 'area': '面积图', 'line': '折线图',
  'combo': '组合图', 'earnings': '收益趋势', 'orders-comparison': '订单对比',
  'revenue-comparison': '收入对比', 'bar-list': '条形列表', 'stage-bars': '阶段条形图',
  'horizontal-funnel': '水平漏斗', 'most-active-dates': '活跃日期', 'steps': '步骤图',
  'segmented-score': '分段评分', 'activity-rings': '活动圆环', 'radial': '径向图',
  'radar': '雷达图', 'contributions-calendar': '贡献日历', 'heatmap': '热力图',
  'scatter': '散点图', 'sankey': '桑基图', 'composer-panel': '消息编辑面板',
  'calendar': '日程日历', 'composer': '消息输入框', 'agent-creator': '创建智能体',
  'agent-limits-card': '用量与限额', 'agent-progress': '执行进度', 'agent-thinking': '思考状态',
  'auth-card': '登录卡片', 'composer-attachments': '附件列表', 'composer-loader': '发送状态',
  'data-grid': '数据网格', 'data-table': '数据表格', 'notification-center': '通知中心',
  'questionnaire': '分步问卷', 'selection-bar': '批量操作栏', 'settings-modal': '设置弹窗',
  'sidebar': '侧栏导航', 'stat-cards': '统计卡片', 'task-list': '任务列表',
  'web-search': '搜索进度',
} satisfies Record<CatalogId, string>);

const compactSamples = new Set(['input', 'textarea', 'number-field', 'time-field', 'select', 'combobox', 'search-field', 'color-picker', 'input-otp', 'slider']);

export function Sample({ id, children }: { id: CatalogId; children: ReactNode }) {
  useLocale();
  return <section id={`sample-${id}`} data-catalog-id={id} tabIndex={-1} aria-labelledby={`sample-title-${id}`}
    className="flex min-w-0 scroll-mt-20 flex-col gap-4 outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4">
    <h2 id={`sample-title-${id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-lg font-medium text-ink">
      {t(sampleLabels[id])}<code className="font-mono text-sm font-normal text-muted">{id}</code>
    </h2>
    <div data-sample-surface className={cn('w-full min-w-0 space-y-3', compactSamples.has(id) && 'max-w-xs')}>{children}</div>
  </section>;
}
export function Feedback({ children }: { children: ReactNode }) { return <output aria-live="polite" className="block break-words text-sm text-muted">{children}</output>; }
