// Author: yunnuo <ymz@ebox.vip>
// Description: Public, session-aware product homepage with product comparison and copyable setup commands.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bot, BookOpen, Check, Copy, Database, FileCheck, FileText, Laptop, Menu, Network, ShieldCheck, Terminal, TestTubes, Users, X } from 'lucide-react';
import { Button, buttonVariants, TabsPrimitive, useMessage } from '@unicore/ui';
import { cn } from '@unicore/ui/cn';
import { t, useLocale, defineMessages } from '../i18n';
import { productCommand, productName } from '../product.gen';
import { BrandLockup } from '../brand';
import { CoreArtwork } from '../components/public-artwork';
import { SiteFooter } from '../site-footer';
import { ClientControls } from '../client-controls';
import { workspaceHomePath, workspaceLinks } from '../shell-tools';
import type { PageProps } from '../router';
import './home.css';

// Only the built-in description follows the UI locale. Preserve instance copy verbatim.
const defaultDescription = defineMessages('面向团队协作、个人本地工作与命令行工具的可扩展应用框架。选择合适的形态，构建自己的业务。');
const forms = defineMessages([
  { id: 'platform', name: '多用户平台', icon: Users, title: '让团队在同一处协作', description: '通过浏览器访问，共享业务空间，以账号、角色和权限管理协作边界。', points: ['统一账号与角色权限', '业务数据、附件与通知', '独立的管理工作台'], carrier: 'Web' },
  { id: 'standalone', name: '单机', icon: Laptop, title: '把专注留给自己的工作', description: '通过本地 Web 或桌面应用使用，同一套单机业务，无需创建账号或登录。', points: ['本地业务数据与附件', 'Web 与桌面两种载体', '设备外观与本机运行监控'], carrier: 'Web / Desktop' },
  { id: 'cli', name: '命令行', icon: Terminal, title: '让工具融入现有流程', description: '从终端直接调用共享核心，处理标准输入与结构化输出，不启动图形界面。', points: ['直接调用共享核心', '支持脚本与管道', '无界面、无自身持久化'], carrier: 'CLI' },
]);
const features = defineMessages([
  { icon: FileText, title: '接口契约与 SDK', description: '通过 OpenAPI 生成 Go 与 TypeScript 的数据类型和 SDK。每个接口独立声明访问权限。', scope: 'Core / Web' },
  { icon: ShieldCheck, title: '账号与权限', description: '平台通过统一账号、多角色和细粒度权限管理访问，支持双重验证、会话保护与操作审计。', scope: 'Platform' },
  { icon: Network, title: '消息与文件', description: '平台可通过站内信、邮件和 Webhook 投递消息。文件支持分片上传、断点续传和本地存储。', scope: 'Platform / Standalone' },
  { icon: Bot, title: 'MCP 接入', description: '启用 MCP 后，AI 客户端可在授权范围内调用业务工具，管理员可查看调用记录。', scope: 'Platform' },
]);
const quickStart = defineMessages([
  { title: '获取源码', description: '克隆仓库并进入项目目录。', command: 'git clone https://github.com/yunnuo88520/Unicore.git\ncd Unicore' },
  { title: '运行示例', description: '安装依赖并启动开发服务，按安装向导配置实例。', command: 'make install && make dev' },
  { title: '创建自己的项目', description: '使用创建器生成独立项目，再按需移除示例模块。', command: 'pnpm create:project \\\n  --directory ../my-app \\\n  --name "My App"' },
]);
const traits = defineMessages(['MIT 开源', '中英双语', '三种产品形态']);
const adminTools = defineMessages([
  '统一账号 · 部门 · 岗位', '多角色与细粒度权限点', '可视化菜单编辑器', '数据范围：全量或自定义部门',
  '操作审计与登录设备', '双重验证与恢复码', '公告与站内通知', '数据字典与定时任务',
]);
const adminCopy = defineMessages({ title: '开箱即用的管理后台', description: '管理员可以按团队分配角色、配置菜单和数据范围，并追踪关键操作。' });
const engineering = defineMessages([
  { icon: Database, title: '数据库迁移', description: '分别管理 SQLite、PostgreSQL 和 MySQL 的迁移，校验已执行的脚本。' },
  { icon: FileCheck, title: '契约双向校验', description: '构建时核对路由和 OpenAPI 声明，检查遗漏的接口与实现。' },
  { icon: TestTubes, title: '自动化测试', description: '用 Go 和 Vitest 检查业务逻辑，用浏览器测试覆盖桌面和移动视口。' },
  { icon: BookOpen, title: '文档与 AI 上下文', description: '通过 make docs 同步契约文档、开发指南和 AI 上下文。' },
]);
export function HomePage({ metadata, client }: PageProps) {
  useLocale();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const policy = useQuery({ queryKey: ['auth-policy'], queryFn: () => client.web!.authPolicy(), enabled: !!client.web && !metadata.current_user });
  const signedIn = !!metadata.current_user;
  const destination = signedIn ? (workspaceHomePath(metadata) || '/workspace') : '/login';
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
    // Wait for the mobile menu to collapse before positioning the section.
    requestAnimationFrame(() => {
      document.getElementById(`${id}-title`)?.focus({ preventScroll: true });
      document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  };
  return <div className="public-home flex min-h-dvh flex-col bg-surface text-ink">
    <a href="#home-main" className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:p-3">{t('跳到主要内容')}</a>
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <nav aria-label={t('站点导航')} className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-8">
        <a href="/" aria-label={metadata.site_name} title={metadata.site_name} className="flex min-w-0 shrink items-center gap-2 text-xl font-medium"><BrandLockup name={metadata.site_name} size={32} maxWidth={180} /></a>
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
      {menuOpen && <div id="home-mobile-nav" className="border-t border-line px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-6xl flex-col items-stretch gap-1">
          <button type="button" className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} onClick={() => scrollTo('home-features')}>{t('产品特性')}</button>
          <button type="button" className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} onClick={() => scrollTo('home-how')}>{t('快速开始')}</button>
          {workspaceLinks.documentation && <a className={cn(buttonVariants({ variant: 'ghost' }), 'justify-start')} href={workspaceLinks.documentation} target="_blank" rel="noopener noreferrer">{t('帮助文档')}</a>}
          <a className={cn(buttonVariants(), 'mt-2')} href={destination}>{action}<ArrowRight size={14} aria-hidden="true" /></a>
        </div>
      </div>}
    </header>
    <main id="home-main" className="flex-1">
      <section aria-labelledby="home-title" className="mx-auto grid max-w-6xl items-center gap-6 px-4 py-10 md:grid-cols-2 md:gap-10 md:px-8 md:py-14 lg:py-16">
        <div className="min-w-0">
          <h1 id="home-title" aria-label={t('一份核心，多种工作方式')} className="text-[clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.16]">
            {t('一份核心，')}<br /><span className="text-accent">{t('多种工作方式')}</span>
          </h1>
          <p className="mt-5 max-w-md text-md leading-relaxed text-muted [overflow-wrap:anywhere]">
            {metadata.site_description && metadata.site_description !== defaultDescription ? metadata.site_description : t(defaultDescription)}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a href={destination} className={buttonVariants({ size: 'lg' })}>{action}<ArrowRight size={16} aria-hidden="true" /></a>
            {canRegister
              ? <a className={buttonVariants({ variant: 'secondary', size: 'lg' })} href="/register">{t('创建账号')}</a>
              : workspaceLinks.quickStart && <a className={buttonVariants({ variant: 'secondary', size: 'lg' })} href={workspaceLinks.quickStart} target="_blank" rel="noopener noreferrer"><BookOpen size={16} aria-hidden="true" />{t('部署文档')}</a>}
          </div>
          <ul className="mt-6 flex flex-wrap items-center gap-y-2 text-sm text-muted">
            {traits.map(trait => <li key={trait} className="border-e border-line-strong px-3 leading-none first:ps-0 last:border-0">{t(trait)}</li>)}
          </ul>
        </div>
        <div className="mx-auto w-full max-w-xs md:max-w-lg"><CoreArtwork /></div>
      </section>
      <FormExplorer />
      <section id="home-features" aria-labelledby="home-features-title" className="home-section">
        <h2 id="home-features-title" tabIndex={-1} className="text-3xl font-semibold">{t('产品特性')}</h2>
        <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
          {features.map(feature => <article key={feature.title} className="flex items-start gap-4">
            <feature.icon size={22} strokeWidth={1.7} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-lg font-medium">{t(feature.title)}</h3>
              <p className="mt-2 text-base leading-relaxed text-muted">{t(feature.description)}</p>
              <p className="mt-2 text-xs text-muted">{feature.scope}</p>
            </div>
          </article>)}
        </div>
        <div className="mt-12 grid items-start gap-7 rounded-2xl bg-primary-soft/60 p-6 md:grid-cols-[2fr_3fr] md:p-9">
          <div>
            <h3 className="text-xl font-semibold">{t(adminCopy.title)}</h3>
            <p className="mt-3 text-base leading-relaxed text-muted">{t(adminCopy.description)}</p>
          </div>
          <ul className="grid gap-x-6 gap-y-4 lg:grid-cols-2">
            {adminTools.map(item => <li key={item} className="flex items-center gap-2 text-base">
              <Check size={16} className="shrink-0 text-accent" aria-hidden="true" />{t(item)}
            </li>)}
          </ul>
        </div>
      </section>
      <section id="home-how" aria-labelledby="home-how-title" className="border-y border-line bg-background">
        <div className="home-section grid items-start gap-9 md:grid-cols-[2fr_3fr]">
          <div>
            <h2 id="home-how-title" tabIndex={-1} className="text-3xl font-semibold">{t('快速开始')}</h2>
            <p className="mt-3 max-w-sm text-md leading-relaxed text-muted">{t('在本机运行示例，或从源码创建自己的应用。')}</p>
            {workspaceLinks.quickStart && <a className="mt-5 inline-flex items-center gap-2 text-base font-medium text-accent underline-offset-4 hover:underline" href={workspaceLinks.quickStart} target="_blank" rel="noopener noreferrer"><BookOpen size={16} aria-hidden="true" />{t('部署文档')}</a>}
          </div>
          <ol className="flex min-w-0 flex-col gap-6">
            {quickStart.map((step, index) => <li key={step.title} className="flex min-w-0 items-start gap-4">
              <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full border border-primary-line bg-surface text-base font-medium text-accent">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-medium">{t(step.title)}</h3>
                <p className="mt-1 text-base text-muted">{t(step.description)}</p>
                <CopyableCommand command={step.command} />
              </div>
            </li>)}
          </ol>
        </div>
      </section>
      <section aria-labelledby="home-eng-title" className="home-section">
        <h2 id="home-eng-title" className="text-3xl font-semibold">{t('工程与维护')}</h2>
        <div className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {engineering.map(item => <article key={item.title}>
            <item.icon size={21} strokeWidth={1.7} className="text-accent" aria-hidden="true" />
            <h3 className="mt-4 text-md font-medium">{t(item.title)}</h3>
            <p className="mt-2 text-base leading-relaxed text-muted">{t(item.description)}</p>
          </article>)}
        </div>
      </section>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-5 px-4 py-8 md:px-8">
          <div className="min-w-0 max-w-full text-xl font-medium"><BrandLockup name={metadata.site_name} size={32} /></div>
          <a href={destination} className={buttonVariants()}>{action}<ArrowRight size={16} aria-hidden="true" /></a>
        </div>
      </div>
    </main>
    <SiteFooter metadata={metadata} />
  </div>;
}

function CopyableCommand({ command }: { command: string }) {
  useLocale();
  const message = useMessage();
  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      message.success(t('已复制'));
    } catch {
      message.error(t('复制失败，请手动选择命令。'));
    }
  }
  return <div className="mt-3 flex min-w-0 items-start gap-2 rounded-lg border border-line bg-surface p-2 ps-4">
    <code className="min-w-0 flex-1 whitespace-pre-wrap py-1.5 font-mono text-sm leading-5 [overflow-wrap:anywhere]">{command}</code>
    <Button variant="ghost" size="icon" aria-label={t('复制命令')} onClick={copy}><Copy size={15} aria-hidden="true" /></Button>
  </div>;
}

function FormExplorer() {
  useLocale();
  return <section aria-label={t('选择你的工作方式')} className="mx-auto max-w-6xl px-4 md:px-8">
    <TabsPrimitive.Root defaultValue="platform" className="rounded-3xl border border-line bg-background">
      <TabsPrimitive.List aria-label={t('产品形态')} className="grid w-full grid-cols-3 gap-0 overflow-visible rounded-none border-0 border-b bg-transparent p-0">
        {forms.map(form => <TabsPrimitive.Trigger key={form.id} value={form.id} className="home-form-tab">
          <form.icon size={18} className="shrink-0" aria-hidden="true" />{t(form.name)}
        </TabsPrimitive.Trigger>)}
      </TabsPrimitive.List>
      {forms.map(form => <TabsPrimitive.Content key={form.id} value={form.id}
        className="home-panel grid items-center gap-5 rounded-b-3xl p-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus md:grid-cols-[3fr_2fr] md:gap-10 md:px-10 md:py-8">
        <div className="min-w-0">
          <p className="font-mono text-sm text-accent">{form.carrier}</p>
          <h2 className="mt-2 text-xl font-semibold">{t(form.title)}</h2>
          <p className="mt-2 max-w-md text-base leading-relaxed text-muted">{t(form.description)}</p>
          {form.id === 'cli' && <code className="mt-3 block font-mono text-sm [overflow-wrap:anywhere]">{productCommand} execute --text &quot;Hello {productName}&quot;</code>}
        </div>
        <ul className="flex flex-col gap-3 md:border-s md:border-line-strong md:ps-10">
          {form.points.map(point => <li key={point} className="flex items-center gap-2.5 text-base"><Check size={16} className="shrink-0 text-accent" aria-hidden="true" />{t(point)}</li>)}
        </ul>
      </TabsPrimitive.Content>)}
    </TabsPrimitive.Root>
  </section>;
}
