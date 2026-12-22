// Author: yunnuo <ymz@ebox.vip>
// Description: Installation progress rail and compact progress indicator for narrow screens.
import { Check } from 'lucide-react';
import { cn } from '@unicore/ui/cn';
import { t, useLocale } from '../i18n';

type Step = { id: string; label: string };

export function InstallationSteps({ steps, current }: { steps: readonly Step[]; current: number }) {
  useLocale();
  const complete = current === steps.length;
  return <nav aria-label={t('安装步骤')} className="account-scene flex min-w-0 flex-col gap-3 md:relative md:overflow-hidden md:px-8 md:pt-20">
    <div className="flex min-w-0 flex-col gap-3 md:mx-auto md:w-60">
      <div className="flex items-center justify-between gap-2 md:flex-col md:items-start md:gap-1.5">
        <h1 className="text-base font-medium text-ink md:text-xl md:font-semibold md:tracking-tight">{t('安装向导')}</h1>
        <p className="hidden text-sm leading-relaxed text-muted md:block">{t('按步骤完成首次初始化配置。')}</p>
        <p className="text-sm tabular-nums text-muted md:sr-only">
          {t('第 {{current}} 步，共 {{total}} 步', { current: Math.min(current + 1, steps.length), total: steps.length })}
        </p>
      </div>
      <ol className="flex gap-1.5 md:mt-3 md:flex-col md:gap-1">
        {steps.map((step, index) => <li key={step.id} aria-current={index === current ? 'step' : undefined}
          className={cn(
            'relative flex min-w-0 flex-1 items-center gap-3 md:flex-none md:rounded-xl md:px-3 md:py-2.5',
            index === current && 'md:bg-surface/85 md:shadow-xs md:ring-1 md:ring-line/70',
          )}>
          <span aria-hidden="true" className={cn('h-1 flex-1 rounded-full md:hidden', index <= current ? 'bg-accent' : 'bg-line-strong')} />
          {index < steps.length - 1 && <span aria-hidden="true" className={cn('absolute start-[27px] top-[42px] hidden h-[calc(100%-12px)] border-s md:block', index < current ? 'border-accent/50' : 'border-line-strong')} />}
          <span aria-hidden="true" className={cn('relative z-10 hidden size-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums md:flex',
            index < current ? 'border-primary-line bg-surface text-accent' : index === current ? 'border-accent bg-accent text-on-primary shadow-xs' : 'border-line-strong bg-surface/70 text-muted')}>
            {index < current ? <Check size={15} strokeWidth={2.5} /> : index + 1}
          </span>
          <span className={cn('sr-only md:not-sr-only md:text-base md:leading-5',
            index === current ? 'font-semibold text-ink' : index < current ? 'font-medium text-ink' : 'text-muted')}>{step.label}</span>
        </li>)}
      </ol>
    </div>
    <div className="hidden min-h-36 md:mt-auto md:block">
      <InstallationStack complete={complete} />
    </div>
  </nav>;
}

// The three server layers sit on the same isometric grid as the connecting traces.
function InstallationStack({ complete }: { complete: boolean }) {
  return <svg viewBox="0 0 240 160" aria-hidden="true" className="absolute inset-x-0 bottom-0 w-full text-accent" fill="none" stroke="currentColor" strokeLinejoin="round">
    <g strokeOpacity=".23">
      <path d="M-12 44 232 166M-12 76 164 164M-12 108 100 164M250 44 10 164M250 76 74 164M250 108 138 164" strokeDasharray="3 4" />
      <path d="m-8 138 48-24 26 13 29-14m144 20-36-18-24 12-38-19m-54-26L42 60 6 78l-16-8m170 8 42-21 44 22" />
    </g>
    {[[40, 114], [202, 57], [179, 127]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.5" className="fill-surface" strokeOpacity=".6" />)}
    {[44, 22, 0].map((offset, layer) => <g key={offset} transform={`translate(0 ${offset})`} strokeOpacity=".65">
      <path d="M67 52v10q0 3 5 6l41 20q7 4 14 0l41-20q5-3 5-6V52" className="fill-primary-soft" />
      <path d="m72 47 41-20q7-4 14 0l41 20q10 5 0 10l-41 20q-7 4-14 0L72 57q-10-5 0-10Z" className="fill-surface" />
      <path d="m78 65 9 4.5m4 2 3 1.5" strokeLinecap="round" />
      <circle cx="162" cy="65" r="1.7" stroke="none" className={complete || layer === 2 ? 'fill-accent' : 'fill-accent/40'} />
    </g>)}
    <path d="m99 52 21-10.5L141 52l-21 10.5Z" className="fill-primary-soft" strokeOpacity=".65" />
    <path d="m110 52 10-5 10 5-10 5Z" className="fill-accent" stroke="none" />
  </svg>;
}
