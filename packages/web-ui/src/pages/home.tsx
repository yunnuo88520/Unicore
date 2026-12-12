// Author: yunnuo <ymz@ebox.vip>
// Description: Public, session-aware product homepage with a quick-start terminal, form comparison and capability cards.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bot, BookOpen, Check, ChevronRight, Copy, Database, FileCheck, FileText, Laptop, Menu, Network, ShieldCheck, Terminal, TestTubes, Users, X } from 'lucide-react';
import { buttonVariants, TabsPrimitive, useMessage } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t, useLocale, defineMessages } from '../i18n';
import { productCommand, productName } from '../product.gen';
import { BrandLockup } from '../brand';
import { SiteFooter } from '../site-footer';
import { ClientControls } from '../client-controls';
import { workspaceLinks } from '../shell-tools';
import type { PageProps } from '../router';
import './home.css';

const forms = defineMessages([
  { id: 'platform', name: '多用户平台', icon: Users, title: '让团队在同一处协作', description: '通过浏览器访问，共享业务空间，以账号、角色和权限管理协作边界。', points: ['统一账号与角色权限', '业务数据、附件与通知', '独立的管理工作台'], carrier: 'Web' },
  { id: 'standalone', name: '单机', icon: Laptop, title: '把专注留给自己的工作', description: '通过本地 Web 或桌面应用使用，同一套单机业务，无需创建账号或登录。', points: ['本地业务数据与附件', 'Web 与桌面两种载体', '设备外观与本机运行监控'], carrier: 'Web / Desktop' },
  { id: 'cli', name: '命令行', icon: Terminal, title: '让工具融入现有流程', description: '从终端直接调用共享核心，处理标准输入与结构化输出，不启动图形界面。', points: ['直接调用共享核心', '支持脚本与管道', '无界面、无自身持久化'], carrier: 'CLI' },
]);
const features = defineMessages([
  { icon: FileText, title: '一套契约，两端生成', description: '从 OpenAPI 契约生成 Go 与 TypeScript 的 DTO 和 SDK；服务端权限逐接口声明，表单、表格与图表开箱可复用。', scope: 'Core / Web' },
  { icon: ShieldCheck, title: '把协作边界说清楚', description: '平台通过统一账号、多角色和细粒度权限管理访问，支持双重验证、会话保护与操作审计。', scope: 'Platform' },
  { icon: Network, title: '让消息与文件各就各位', description: '业务事件走站内信、邮件、企业微信与 Webhook；统一上传组件支持分片、断点续传与本地或云端存储。', scope: 'Platform / Standalone' },
  { icon: Bot, title: '接入 AI 生态', description: '可选启用的 MCP 服务让外部 AI 客户端在授权与数据范围内调用业务能力，治理、审计与调用记录齐备。', scope: 'Platform' },
]);
const quickStart = defineMessages([
  { title: '选择适合的形态', description: '团队选平台，个人选单机，脚本选命令行；单机可使用 Web 或桌面载体。', command: '' },
  { title: '跑起来看真实效果', description: '安装向导配置数据库，创建管理员后进入工作空间；全部能力都是真实实现，没有模拟数据。', command: 'make install\nmake dev' },
  { title: '长成你的业务', description: '用创建器生成干净的业务项目，裁掉示例模块，换成你自己的领域与页面。', command: 'pnpm create:project \\\n  --directory ../my-app \\\n  --name "My App"' },
]);
const traits = defineMessages({ source: '一份源码', forms: '三种产品形态', bilingual: '中英双语', mit: 'MIT 开源' });
const adminTools = defineMessages([
  '统一账号 · 部门 · 岗位', '多角色与细粒度权限点', '可视化菜单编辑器', '数据范围：全量或自定义部门',
  '操作审计与登录设备', '双重验证与恢复码', '公告与站内通知', '数据字典与定时任务',
]);
const adminCopy = defineMessages({ title: '开箱即用的管理后台', description: '装完就有完整的管理面：账号、组织、角色、菜单与审计都是真实实现，不必从零拼装，也不必先写一行业务代码。' });
const engineering = defineMessages([
  { icon: Database, title: '三方言迁移', description: '同一套业务结构在 SQLite、PostgreSQL 与 MySQL 上以冻结字节升级，兼容与回滚有据可依。' },
  { icon: FileCheck, title: '契约双向校验', description: '路由与 OpenAPI 契约互相遍历核对，缺声明或缺实现直接构建失败，接口永不悄悄漂移。' },
  { icon: TestTubes, title: '全矩阵测试', description: '每次提交运行 Go 单测、前端 Vitest、双视口 E2E 与三平台桌面构建，回归由流水线兜住。' },
  { icon: BookOpen, title: '文档与 AI 上下文', description: 'make docs 同步生成文档站、使用文档与 AI 上下文，规范沉淀在仓库里而非口口相传。' },
]);
const engineeringCopy = defineMessages({ title: '为长期维护而生', description: '工程化不是口号：契约、迁移、测试与文档在每次提交里都被真实执行，升级与审计随时可回放。' });

export function HomePage({ metadata, client }: PageProps) {
  useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const policy = useQuery({ queryKey: ['auth-policy'], queryFn: () => client.web!.authPolicy(), enabled: !!client.web && !metadata.current_user });
  const signedIn = !!metadata.current_user;
  const destination = signedIn ? '/' : '/login';
  const action = signedIn ? t('进入工作空间') : t('登录工作空间');
  const canRegister = !signedIn && policy.data?.registration_enabled === true;
  useEffect(() => {
    if (!menuOpen) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus(); } };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [menuOpen]);
  const scrollTo = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  return <div className="public-home flex min-h-dvh flex-col bg-background text-ink">
    <a href="#home-main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3">{t('跳到主要内容')}</a>
    <header className="sticky top-0 z-40 border-b border-line bg-background">
      <nav aria-label={t('站点导航')} className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-8">
        <a href="/home" aria-label={metadata.site_name} title={metadata.site_name} className="flex min-w-0 shrink items-center gap-2 text-lg font-semibold"><BrandLockup name={metadata.site_name} size={32} maxWidth={180} /></a>
        <div className="hidden items-center gap-1 lg:flex">
          <button type="button" className={buttonVariants({ variant: 'ghost' })} onClick={() => scrollTo('home-features')}>{t('产品特性')}</button>
          <button type="button" className={buttonVariants({ variant: 'ghost' })} onClick={() => scrollTo('home-how')}>{t('快速开始')}</button>
          {workspaceLinks.documentation && <a className={buttonVariants({ variant: 'ghost' })} href={workspaceLinks.documentation} target="_blank" rel="noopener noreferrer">{t('帮助文档')}</a>}
        </div>
        <div className="flex items-center gap-2">
          <ClientControls showAppearanceSettings={false} />
          <a className={cn(buttonVariants({ size: 'sm' }), 'hidden sm:inline-flex')} href={destination}>{action}<ArrowRight size={14} aria-hidden="true" /></a>
          <button ref={menuButton} type="button" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'lg:hidden')} aria-label={t(menuOpen ? '关闭导航' : '打开导航')} aria-expanded={menuOpen} aria-controls="home-mobile-nav" onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </nav>
      {menuOpen && <div id="home-mobile-nav" className="home-enter border-t border-line px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl flex-col items-stretch gap-1">
          <button type="button" className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} onClick={() => scrollTo('home-features')}>{t('产品特性')}</button>
          <button type="button" className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} onClick={() => scrollTo('home-how')}>{t('快速开始')}</button>
          {workspaceLinks.documentation && <a className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} href={workspaceLinks.documentation} target="_blank" rel="noopener noreferrer">{t('帮助文档')}</a>}
          <a className={cn(buttonVariants(), 'mt-2')} href={destination}>{action}<ArrowRight size={14} aria-hidden="true" /></a>
        </div>
      </div>}
    </header>
    <main id="home-main" className="flex-1">
      <section className="home-hero px-4 py-16 md:px-8 md:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div className="home-enter min-w-0">
            <p className="mb-6 flex items-center gap-3 text-sm text-muted"><span className="h-px w-8 bg-accent" aria-hidden="true" />{t('由你掌握的工作空间')}</p>
            <h1 className="text-[clamp(2.25rem,4.5vw,4rem)] font-medium leading-[1.15] tracking-tight">
              <span className="sr-only">{t('一份核心，多种工作方式')}</span>
              <span aria-hidden="true">{t('一份核心，')}<br /><span className="home-gradient">{t('多种工作方式')}</span></span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-muted">{metadata.site_description || t('面向团队协作、个人本地工作与命令行工具的可扩展应用框架。选择合适的形态，构建自己的业务。')}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href={destination} className={cn(buttonVariants({ size: 'lg' }), 'h-11')}>{action}<ArrowRight size={16} aria-hidden="true" /></a>
              {workspaceLinks.quickStart && <a href={workspaceLinks.quickStart} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'secondary', size: 'lg' }), 'h-11')}><BookOpen size={16} aria-hidden="true" />{t('部署文档')}</a>}
            </div>
            {canRegister && <p className="mt-4 text-sm text-muted">{t('还没有账号？')} <a href="/register" className="text-accent underline-offset-4 hover:underline">{t('创建账号')}</a></p>}
            <QuickStartTerminal />
            <p className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>{t(traits.source)}</span><span aria-hidden="true" className="text-subtle">·</span>
              <span>{t(traits.forms)}</span><span aria-hidden="true" className="text-subtle">·</span>
              <span>{t(traits.bilingual)}</span><span aria-hidden="true" className="text-subtle">·</span>
              <span>{t(traits.mit)}</span>
            </p>
          </div>
          <FormExplorer />
        </div>
      </section>
      <section id="home-features" aria-labelledby="home-features-title" className="scroll-mt-24 border-y border-line bg-surface px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 max-w-2xl"><p className="mb-3 text-sm text-muted">{t('产品特性')}</p><h2 id="home-features-title" className="text-3xl font-medium leading-tight">{t('把基础做好，让业务向前')}</h2><p className="mt-4 text-sm leading-relaxed text-muted">{t('不同形态承担不同的工作，功能边界清晰，按实际需要选择。')}</p></div>
          <div className="grid gap-4 sm:grid-cols-2">
            {features.map(feature => <article key={feature.title} className="home-card flex flex-col gap-3 rounded-2xl border border-line bg-background p-6">
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-accent"><feature.icon size={20} strokeWidth={1.5} aria-hidden="true" /></span>
              <div><h3 className="text-base font-medium">{t(feature.title)}</h3><p className="mt-2 text-sm leading-relaxed text-muted">{t(feature.description)}</p></div>
              <p className="mt-auto pt-1 font-mono text-xs text-muted">{feature.scope}</p>
            </article>)}
          </div>
        </div>
      </section>
      <section aria-labelledby="home-admin-title" className="scroll-mt-24 border-y border-line bg-surface px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
          <div>
            <p className="mb-3 text-sm text-muted">{t('平台治理')}</p>
            <h2 id="home-admin-title" className="text-3xl font-medium leading-tight">{t(adminCopy.title)}</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">{t(adminCopy.description)}</p>
          </div>
          <ul className="grid content-start gap-x-8 gap-y-3 sm:grid-cols-2">
            {adminTools.map(item => <li key={item} className="flex items-center gap-2.5 border-b border-line pb-3 text-sm">
              <Check size={15} className="shrink-0 text-accent" aria-hidden="true" />{t(item)}
            </li>)}
          </ul>
        </div>
      </section>
      <section id="home-how" aria-labelledby="home-how-title" className="scroll-mt-24 px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-6xl">
          <h2 id="home-how-title" className="text-3xl font-medium">{t('从选择到开始，路径清楚')}</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {quickStart.map((step, index) => <article key={step.title} className="home-card flex flex-col rounded-2xl border border-line bg-surface p-6">
              <span className="font-mono text-sm tabular-nums text-accent">0{index + 1}</span>
              <h3 className="mt-3 text-base font-medium">{t(step.title)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(step.description)}</p>
              {step.command && <CopyableCommand command={step.command} className="mt-auto pt-4" />}
            </article>)}
          </div>
        </div>
      </section>
      <section aria-labelledby="home-eng-title" className="scroll-mt-24 border-t border-line bg-surface px-4 py-16 md:px-8 md:py-20">
        <div className="mx-auto max-w-6xl">
          <div className="mb-10 max-w-2xl"><p className="mb-3 text-sm text-muted">{t('工程化')}</p><h2 id="home-eng-title" className="text-3xl font-medium leading-tight">{t(engineeringCopy.title)}</h2><p className="mt-4 text-sm leading-relaxed text-muted">{t(engineeringCopy.description)}</p></div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {engineering.map(item => <article key={item.title} className="home-card flex flex-col gap-3 rounded-2xl border border-line bg-background p-5">
              <span className="flex size-9 items-center justify-center rounded-lg bg-primary-soft text-accent"><item.icon size={18} strokeWidth={1.5} aria-hidden="true" /></span>
              <div><h3 className="text-sm font-medium">{t(item.title)}</h3><p className="mt-2 text-xs leading-relaxed text-muted">{t(item.description)}</p></div>
            </article>)}
          </div>
        </div>
      </section>
      <section className="border-t border-line px-4 py-12 md:px-8 md:py-16" aria-label={t('开始使用')}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6"><div><h2 className="text-2xl font-medium">{t('下一步，进入你的工作空间')}</h2><p className="mt-2 text-sm text-muted">{t('继续已有工作，或阅读文档了解部署与扩展。')}</p></div><a href={destination} className={cn(buttonVariants({ size: 'lg' }), 'h-11')}>{action}<ArrowRight size={16} aria-hidden="true" /></a></div>
      </section>
    </main>
    <SiteFooter metadata={metadata} />
  </div>;
}

/** The one command a developer copies first: clone, install and run the demo. */
function QuickStartTerminal() {
  const message = useMessage();
  const command = 'git clone https://github.com/yunnuo88520/Unicore.git\ncd Unicore\nmake install && make dev';
  return <div className="home-terminal mt-8 max-w-lg rounded-xl border border-line bg-surface" aria-label={t('快速开始命令')}>
    <div className="flex items-center justify-between border-b border-line px-4 py-2">
      <span className="flex items-center gap-1.5" aria-hidden="true"><i className="size-2.5 rounded-full bg-danger/70" /><i className="size-2.5 rounded-full bg-warning/70" /><i className="size-2.5 rounded-full bg-success/70" /></span>
      <button type="button" className="flex items-center gap-1 text-xs text-muted hover:text-ink" onClick={() => { void navigator.clipboard.writeText(command); message.success(t('已复制')); }}>
        <Copy size={12} aria-hidden="true" />{t('复制')}
      </button>
    </div>
    <code className="block overflow-x-auto px-4 py-3 text-muted">{'$ git clone https://github.com/yunnuo88520/Unicore.git\n$ cd Unicore\n$ make install && make dev'}</code>
  </div>;
}

/** A single command line with copy affordance, used inside step cards. */
function CopyableCommand({ command, className }: { command: string; className?: string }) {
  const message = useMessage();
  const copy = () => { void navigator.clipboard.writeText(command); message.success(t('已复制')); };
  return <div className={cn('flex items-center justify-between gap-2 rounded-lg border border-line bg-background px-3 py-2', className)}>
    <code className="home-terminal block min-w-0 flex-1 overflow-x-auto whitespace-pre text-xs text-muted">{command}</code>
    <button type="button" className="shrink-0 text-muted hover:text-ink" aria-label={t('复制命令')} onClick={copy}><Copy size={13} aria-hidden="true" /></button>
  </div>;
}

/** The accessible heading stays whole while the visual copy carries the accent gradient. */
function FormExplorer() {
  const [active, setActive] = useState('platform');
  return <TabsPrimitive.Root value={active} onValueChange={setActive} className="home-enter min-w-0 rounded-2xl border border-line bg-surface shadow-card">
    <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4"><p className="flex items-center gap-2 text-sm font-medium"><Network size={16} aria-hidden="true" />{t('选择你的工作方式')}</p><span className="font-mono text-xs text-muted">{productName}</span></div>
    <div className="p-4 sm:p-6">
      <TabsPrimitive.List aria-label={t('产品形态')} className="w-full justify-center border-0 bg-surface-alt shadow-none">
        {forms.map(form => <TabsPrimitive.Trigger key={form.id} value={form.id} className="min-w-0 flex-1 gap-2 px-2"><form.icon size={16} aria-hidden="true" /><span>{t(form.name)}</span></TabsPrimitive.Trigger>)}
      </TabsPrimitive.List>
      {forms.map(form => <TabsPrimitive.Content key={form.id} value={form.id} className="home-panel min-h-80 pt-8 outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <div className="mb-6 flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-xl bg-primary-soft text-accent"><form.icon size={24} strokeWidth={1.5} aria-hidden="true" /></span><span className="font-mono text-xs text-muted">{form.carrier}</span></div>
        <h2 className="text-xl font-medium">{t(form.title)}</h2><p className="mt-3 text-sm leading-relaxed text-muted">{t(form.description)}</p>
        <ul className="mt-6 flex flex-col gap-3">{form.points.map(point => <li key={point} className="flex items-center gap-2 text-sm"><Check size={16} className="shrink-0 text-accent" aria-hidden="true" />{t(point)}</li>)}</ul>
        {form.id === 'cli' && <code className="mt-5 block break-words rounded-lg bg-surface-alt px-3 py-2 text-xs">{productCommand} execute --text &quot;Hello {productName}&quot;</code>}
      </TabsPrimitive.Content>)}
    </div>
    <div className="flex items-center gap-2 border-t border-line px-6 py-4 text-xs text-muted"><ChevronRight size={14} aria-hidden="true" />{t('单机的 Web 与桌面载体，提供等效的产品能力')}</div>
  </TabsPrimitive.Root>;
}
