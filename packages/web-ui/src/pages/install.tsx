// Author: yunnuo <ymz@ebox.vip>
// Description: First-run installation wizard on the shared form layer: environment, profile, database and administrator.
import { FloatingError } from '@unicore/ui/message';
import { t, useLocale, defineMessages } from '../i18n';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, CheckCircle2, LockKeyhole, PlugZap, RotateCw, Users, UserRound } from 'lucide-react';
import type { Bootstrap, DatabaseCheck, DatabaseInput, InstallInput, InstallResult, WebClient } from '@unicore/sdk';
import type { PageProps } from '../router';
import { BrandLockup } from '../brand';
import { LanguageControl } from '../client-controls';
import { productName, productSlug } from '../product.gen';
import { FieldFeedback, AppField, AppForm, useAppForm } from '@unicore/form';
import { AppCheckboxField, AppControllerField } from '@unicore/form/fields';
import { Alert, Button, FormGrid, Input, RadioGroup, RadioGroupItem, SimpleSelect } from '@unicore/ui';
import { InstallationSteps } from '../components/installation-steps';
import './auth.css';

type Profile = Bootstrap['profile'];
type WizardDatabase = { driver: DatabaseInput['driver']; dsn: string; host: string; port: number; name: string; username: string; password: string; tls: boolean; tls_verify: boolean };
type WizardValues = {
  profile: Profile;
  database: WizardDatabase;
  site_name: string;
  base_url: string;
  admin_username: string;
  admin_email: string;
  admin_password: string;
  reset_database: boolean;
  database_confirmation: string;
};
type StepKey = 'credentials' | 'profile' | 'database' | 'admin' | 'confirm';

// Validation messages reuse contract wording so the catalog stays the single source.
const MESSAGES = defineMessages({
  required: '此项为必填',
  pattern: '格式不正确',
  email: '请输入有效邮箱',
  atLeast12: '至少 12 个字符',
  atLeast32: '至少 32 个字符',
});
const STEP_LABELS = defineMessages({
  credentials: '安装凭据', profile: '运行形态', database: '数据库', admin: '管理员', confirm: '确认安装',
});
const DRIVERS = { mysql: 'MySQL', postgres: 'PostgreSQL', sqlite: 'SQLite' } as const;
const DATABASE_NAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,62}$/;
const ACCOUNT_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_MIN = 32;
const TOKEN_MAX = 256;
const LOCAL_FIELDS = ['database.host', 'database.name', 'database.username', 'site_name', 'admin_username', 'admin_email', 'admin_password'] as const;

function defaults(driver: WizardDatabase['driver']): WizardDatabase {
  return driver === 'sqlite'
    ? { driver, dsn: '', host: '', port: 3306, name: '', username: '', password: '', tls: false, tls_verify: false }
    : { driver, dsn: '', host: '127.0.0.1', port: driver === 'mysql' ? 3306 : 5432, name: productSlug, username: driver === 'mysql' ? 'root' : 'postgres', password: '', tls: false, tls_verify: false };
}

/** The wizard keeps every field defined for the form layer; SQLite payloads stay minimal like the contract expects. */
function payloadDatabase(database: WizardDatabase): DatabaseInput {
  return database.driver === 'sqlite'
    ? { driver: 'sqlite', dsn: '' }
    : { driver: database.driver, dsn: '', host: database.host, port: database.port, name: database.name, username: database.username, password: database.password, tls: database.tls, tls_verify: database.tls_verify };
}

function stepListFor(profile: Profile): StepKey[] {
  return profile === 'web-platform' ? ['credentials', 'profile', 'database', 'admin', 'confirm'] : ['credentials', 'profile', 'database', 'confirm'];
}

export function InstallPage({ client, metadata, refresh }: PageProps) {
  const router = useRouter();
  if (!client.web) return null;
  return <InstallWizard web={client.web} initialProfile={metadata.profile} onDone={result => {
    if (result.profile === 'web-platform') { window.location.assign(result.admin_url); return; }
    window.history.replaceState({}, '', '/');
    void router.navigate({ to: '/' });
    refresh();
  }} />;
}

export function InstallWizard({ web, initialProfile, onDone }: { web: WebClient; initialProfile: Bootstrap['profile']; onDone: (result: InstallResult) => void }) {
  useLocale();
  const status = useQuery({ queryKey: ['install-status'], queryFn: () => web.installStatus() });
  const [step, setStep] = useState(0);
  const [token, setToken] = useState('');
  const [tokenError, setTokenError] = useState('');
  const tokenID = useId();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [result, setResult] = useState<InstallResult>();
  const complete = useMutation({ meta: { errorFeedback: 'local' }, mutationFn: (input: InstallInput) => web.completeInstall(token, input) });
  const verify = useMutation({ meta: { errorFeedback: 'local' }, mutationFn: (value: { token: string; database: DatabaseInput }) => web.verifyDatabase(value.token, value.database) });
  // The form layer binds onSubmit once; mirrors keep the handler in sync with wizard control state.
  const mirrors = useRef({ step: 0, token: '' });
  const validateRef = useRef<(target: number) => Promise<boolean>>(async () => true);
  const form = useAppForm<WizardValues>({
    schema: 'InstallInput',
    defaultValues: {
      profile: initialProfile === 'web-standalone' ? 'web-standalone' : 'web-platform',
      database: defaults('mysql'),
      site_name: productName,
      base_url: window.location.origin,
      admin_username: '',
      admin_email: '',
      admin_password: '',
      reset_database: false,
      database_confirmation: '',
    },
    onSubmit: async values => {
      const { step: currentStep } = mirrors.current;
      const list = stepListFor(values.profile);
      if (currentStep < list.length - 1) {
        if (await validateRef.current(currentStep)) setStep(value => value + 1);
        return;
      }
      const saved = await complete.mutateAsync({
        profile: values.profile,
        database: payloadDatabase(values.database),
        site_name: values.site_name,
        base_url: values.base_url,
        admin_username: values.admin_username,
        admin_email: values.admin_email,
        admin_password: values.admin_password,
        reset_database: values.reset_database,
        database_confirmation: values.database_confirmation,
      }).catch(error => { form.applyServerError(error); return null; });
      if (saved) {
        setResult(saved);
        setToken('');
        form.setValue('database', { ...values.database, dsn: '', password: '' });
        form.setValue('admin_password', '');
      }
    },
  });
  const input = form.watch();
  const manualErrors = new Set(LOCAL_FIELDS.filter(name => form.getFieldState(name).error?.type === 'manual'));
  function revalidateEditedField(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const name = event.target.name as typeof LOCAL_FIELDS[number];
    if (!manualErrors.has(name) || form.getFieldState(name).error?.type === 'server') return;
    const value = String(form.getValues(name) ?? '');
    let message: string | undefined;
    if (name === 'admin_password') message = value.length < 12 ? MESSAGES.atLeast12 : undefined;
    else if (!value.trim()) message = MESSAGES.required;
    else if (name === 'admin_username' && !ACCOUNT_PATTERN.test(value)) message = MESSAGES.pattern;
    else if (name === 'admin_email' && !EMAIL_PATTERN.test(value)) message = MESSAGES.email;
    else if (name === 'database.name' && !DATABASE_NAME_PATTERN.test(value)) message = MESSAGES.pattern;
    if (message) form.setError(name, { type: 'manual', message });
    else form.clearErrors(name);
  }
  // Only an absent field means an older server. An explicit empty list stays closed.
  const profiles = (status.data?.enabled_profiles ?? ['web-platform', 'web-standalone'])
    .filter((p): p is 'web-platform' | 'web-standalone' => p === 'web-platform' || p === 'web-standalone');
  const selected = profiles.includes(input.profile as 'web-platform' | 'web-standalone') ? input.profile : profiles[0];
  useEffect(() => {
    if (selected && selected !== input.profile) form.setValue('profile', selected);
  }, [selected, input.profile, form]);
  const stepList = stepListFor(input.profile);
  const current = stepList[step];
  const previousStep = useRef(step);
  useEffect(() => {
    if (step !== previousStep.current || result) stepHeading.current?.focus();
    previousStep.current = step;
  }, [step, result]);
  const titles: Record<StepKey, string> = {
    credentials: t('验证安装凭据'), profile: t('选择运行形态'), database: t('连接数据库'),
    admin: t('设置管理员'), confirm: t('确认安装'),
  };
  const steps = stepList.map(id => ({ id, label: t(STEP_LABELS[id]) }));
  const last = step === stepList.length - 1;
  const check: DatabaseCheck | undefined = verify.isSuccess && verify.variables.token === token
    && JSON.stringify(verify.variables.database) === JSON.stringify(payloadDatabase(input.database)) ? verify.data : undefined;
  const occupied = !!check && check.table_count > 0;
  const resetAllowed = !!check && (check.reset_allowed ?? !check.initialized);
  const canContinue = !!check && resetAllowed && (!occupied || (input.reset_database && input.database_confirmation === check.database_name));
  const needsTest = current === 'database' && !check;
  mirrors.current = { step, token };
  // Registration owns the values; editing any database field invalidates prior verification and consent.
  function touchDatabase() {
    form.setValue('reset_database', false);
    form.setValue('database_confirmation', '');
    verify.reset();
    complete.reset();
  }
  function updateDatabase(patch: Partial<WizardDatabase>) {
    form.setValue('database', { ...form.getValues('database'), ...patch });
    touchDatabase();
  }
  async function validateStep(target: number): Promise<boolean> {
    if (!profiles.length) return false;
    const key = stepListFor(form.getValues('profile'))[target];
    if (key === 'credentials') {
      const ok = token.length >= TOKEN_MIN && token.length <= TOKEN_MAX;
      setTokenError(ok ? '' : token.length < TOKEN_MIN ? t(MESSAGES.atLeast32) : t('最多 {{count}} 个字符', { count: TOKEN_MAX }));
      return ok;
    }
    if (key === 'database') {
      if (!canContinue) return false;
      if (form.getValues('database').driver === 'sqlite') return true;
      if (!(await form.trigger(['database.host', 'database.port', 'database.name', 'database.username', 'database.password']))) return false;
      const database = form.getValues('database');
      let ok = true;
      if (!database.host.trim()) { form.setError('database.host', { type: 'manual', message: MESSAGES.required }); ok = false; }
      if (!database.name.trim()) { form.setError('database.name', { type: 'manual', message: MESSAGES.required }); ok = false; }
      else if (!DATABASE_NAME_PATTERN.test(database.name)) { form.setError('database.name', { type: 'manual', message: MESSAGES.pattern }); ok = false; }
      if (!database.username.trim()) { form.setError('database.username', { type: 'manual', message: MESSAGES.required }); ok = false; }
      return ok;
    }
    if (key === 'admin') {
      const values = form.getValues();
      let ok = true;
      if (!values.site_name.trim()) { form.setError('site_name', { type: 'manual', message: MESSAGES.required }); ok = false; }
      if (!values.admin_username.trim()) { form.setError('admin_username', { type: 'manual', message: MESSAGES.required }); ok = false; }
      else if (!ACCOUNT_PATTERN.test(values.admin_username)) { form.setError('admin_username', { type: 'manual', message: MESSAGES.pattern }); ok = false; }
      if (!values.admin_email.trim()) { form.setError('admin_email', { type: 'manual', message: MESSAGES.required }); ok = false; }
      else if (!EMAIL_PATTERN.test(values.admin_email)) { form.setError('admin_email', { type: 'manual', message: MESSAGES.email }); ok = false; }
      if (values.admin_password.length < 12) { form.setError('admin_password', { type: 'manual', message: MESSAGES.atLeast12 }); ok = false; }
      return ok;
    }
    return true;
  }
  validateRef.current = validateStep;
  async function advance() {
    if (await validateStep(step)) setStep(value => value + 1);
  }
  function testConnection() {
    // The connection probe must stay runnable before any check exists; consent only gates the next step.
    verify.mutate({ token, database: payloadDatabase(form.getValues('database')) });
  }
  return <main data-slot="installation-panel" className="account-panel relative m-auto flex w-full min-w-0 max-w-lg flex-col gap-7 rounded-3xl border border-line bg-surface px-4 py-6 sm:px-8 md:max-w-[min(66rem,88vw)] md:gap-0 md:overflow-hidden md:p-0">
    <header className="flex min-w-0 items-center justify-between gap-4 md:absolute md:inset-x-0 md:top-0 md:z-20 md:px-6 md:py-4">
      <div className="flow-brand min-w-0 text-xl font-medium text-ink"><BrandLockup size={32} /></div>
      <LanguageControl />
    </header>
    <div className="grid min-w-0 items-stretch gap-6 md:min-h-[min(48rem,66dvh)] md:grid-cols-[40%_minmax(0,1fr)] md:gap-0">
      <InstallationSteps steps={steps} current={result ? steps.length : step} />
      <div className="flex min-w-0 flex-col justify-center md:px-8 md:pb-8 md:pt-24 lg:px-12 lg:pb-10 lg:pt-24">
        <div className="mx-auto flex w-full min-w-0 max-w-[28rem] flex-col">
      {result ? <div className="flex min-w-0 flex-col items-start justify-center gap-5">
        <CheckCircle2 size={36} className="text-success" aria-hidden="true" />
        <h2 ref={stepHeading} tabIndex={-1} className="text-2xl font-semibold text-ink outline-none">{t('安装完成')}</h2>
        <p className="text-base text-muted">{t('配置已保存。现在可以进入工作空间，重启服务后会自动恢复。')}</p>
        <dl className="grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3 border-y border-line py-5 text-base">
          <dt className="text-muted">{t('运行形态')}</dt><dd className="text-ink">{result.profile === 'web-platform' ? t('Web 多用户平台') : t('Web 单机')}</dd>
          <dt className="text-muted">{t('用户入口')}</dt><dd className="break-all text-ink"><a className="text-accent underline underline-offset-4" href={result.site_url}>{result.site_url}</a></dd>
          {result.admin_url ? <><dt className="text-muted">{t('管理后台')}</dt><dd className="break-all text-ink"><a className="text-accent underline underline-offset-4" href={result.admin_url}>{result.admin_url}</a></dd></>
            : <><dt className="text-muted">{t('设置入口')}</dt><dd className="break-all text-ink"><a className="text-accent underline underline-offset-4" href={result.settings_url}>{result.settings_url}</a></dd></>}
        </dl>
        <Button className="h-11" onClick={() => onDone(result)}>{t('进入工作空间')}<ArrowRight size={15} aria-hidden="true" /></Button>
      </div> : <>
        <AppForm form={form} className="flex flex-col gap-4 [&_button[aria-pressed]]:h-11 [&_button[role=combobox]]:h-11 [&_input]:h-11">
          <h2 ref={stepHeading} tabIndex={-1} className="text-2xl font-semibold text-ink outline-none">{titles[current]}</h2>
          {current === 'credentials' && <>
            <p className="-mt-2 text-base text-muted">{t('从服务器私有数据目录的 bootstrap.token 文件中复制一次性凭据。')}</p>
            {status.isError && status.data && <FloatingError action={<Button type="button" variant="secondary" size="sm" pending={status.isFetching} onClick={() => void status.refetch()}>{t('重试')}</Button>}>{t(status.error.message)}</FloatingError>}
            <div className="flex flex-col gap-4 border-y border-line py-5">
              {status.isPending ? <p role="status" className="text-sm text-muted">{t('正在检查环境…')}</p>
                : status.isError && !status.data ? <Alert variant="danger" action={<Button type="button" variant="secondary" size="sm" pending={status.isFetching} onClick={() => void status.refetch()}>{t('重试')}</Button>}>{t(status.error.message)}</Alert>
                : status.data.checks.map(item => <div key={item.name} className="flex items-start gap-2">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <strong className="text-base font-medium text-ink">{t(item.name)}</strong>
                      <small className="text-sm text-muted">{t(item.detail)}</small>
                    </span>
                  </div>)}
            </div>
            {status.data?.status === 'INSTALL_FAILED' && <p className="text-sm text-muted">{t('上次安装未完成。修正配置后可持原凭据重试；已完成的实例不会再次安装。')}</p>}
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor={tokenID} className="text-sm font-medium text-ink">{t('一次性安装凭据')}<span aria-hidden="true" className="ms-1 text-danger">*</span></label>
              <p id={`${tokenID}-hint`} className="text-xs leading-5 text-muted">{t('填写 {{min}} 至 {{max}} 个字符', { min: TOKEN_MIN, max: TOKEN_MAX })}</p>
              <Input aria-label={t('一次性安装凭据')} id={tokenID} name="bootstrap_token" type="password" strength={false} required autoComplete="off" minLength={TOKEN_MIN} maxLength={TOKEN_MAX} aria-describedby={[`${tokenID}-hint`, tokenError && `${tokenID}-error`].filter(Boolean).join(' ')} aria-invalid={tokenError ? true : undefined} value={token} onChange={event => {
                const value = event.target.value;
                setToken(value);
                if (tokenError) setTokenError(value.length < TOKEN_MIN ? t(MESSAGES.atLeast32) : value.length > TOKEN_MAX ? t('最多 {{count}} 个字符', { count: TOKEN_MAX }) : '');
                verify.reset();
              }} />
              <FieldFeedback id={`${tokenID}-error`} message={tokenError} />
            </div>
            <details className="text-sm text-muted"><summary className="w-fit cursor-pointer font-medium text-accent">{t('安装凭据在哪里？')}</summary><p className="mt-3 leading-relaxed text-muted">{t('用于确认你拥有服务器，防止他人抢先创建管理员。服务器首次启动已自动生成，请从私有数据目录的 bootstrap.token 文件读取；它与加密密钥不同，也不会存入浏览器。凭据失效时，删除数据目录中的 bootstrap.token 并重启服务即可重新生成。')}</p></details>
          </>}
          {current === 'profile' && <>
            <p className="-mt-3 text-base text-muted">{t('安装完成后固定运行形态，更改模式需要独立部署与数据迁移。')}</p>
            {profiles.length === 1 ? <p role="status" className="text-base text-ink">{t('此应用已固定运行形态：{{profile}}', { profile: profiles[0] === 'web-platform' ? t('多用户平台') : t('单机模式') })}</p> : <RadioGroup label={t('运行形态')} name="profile" value={input.profile} onValueChange={profile => { form.setValue('profile', profile as Profile); form.setValue('site_name', productName); }} className="grid grid-cols-1 gap-3">
              {profiles.map(profile => <RadioGroupItem key={profile} value={profile}
                itemLabel={profile === 'web-platform' ? t('多用户平台') : t('单机模式')} className="gap-4 p-5 text-start">
                {profile === 'web-platform' ? <Users size={22} aria-hidden="true" /> : <UserRound size={22} aria-hidden="true" />}
                <span className="flex min-w-0 flex-col gap-1">
                  <strong className="text-md font-medium">{profile === 'web-platform' ? t('多用户平台') : t('单机模式')}</strong>
                  <small className="text-base text-muted">{profile === 'web-platform' ? t('独立账号、角色权限与管理后台') : t('个人工作空间，无用户和登录流程')}</small>
                </span>
              </RadioGroupItem>)}
            </RadioGroup>}
          </>}
          {current === 'database' && <>
            <DatabaseFields database={input.database} onEdit={event => { touchDatabase(); revalidateEditedField(event); }} onUpdate={updateDatabase} />
            {verify.isError && <FloatingError>{t(verify.error.message)}</FloatingError>}
            {check && <>
              <div className="flex flex-wrap items-center gap-3">
                <p role="status" className="flex items-center gap-2 text-base font-medium text-success">
                  <CheckCircle2 size={16} aria-hidden="true" />{t('连接测试成功')}
                </p>
                <Button type="button" variant="link" size="sm" onClick={testConnection}><RotateCw size={14} aria-hidden="true" />{t('重新测试')}</Button>
              </div>
              {!resetAllowed ? <p role="alert" className="text-sm text-danger">{t('此数据库属于其他实例或无法确认归属，禁止覆盖。请使用新的空数据库，或恢复原实例配置。')}</p>
                : occupied ? <div className="flex flex-col gap-2 rounded-lg border border-danger-line bg-danger-soft px-3.5 py-3">
                    {check.initialized && <p className="text-sm text-danger">{t('已识别为本站原数据库。重新安装会删除原账号、设置和业务数据，不会保留原站内容。')}</p>}
                    <strong className="text-sm text-danger">{t('将清空数据库 {{name}}', { name: check.database_name })}</strong>
                    <p className="text-sm text-danger">{t('检测到 {{count}} 个表或视图。完成安装将删除这些对象及其数据，此操作无法撤销；请先备份。', { count: check.table_count })}</p>
                    <AppCheckboxField name="reset_database" label={t('我已备份，确认清空目标数据库并初始化')} />
                    <AppField required name="database_confirmation" label={t('输入数据库名确认')}><Input autoComplete="off" /></AppField>
                  </div>
                : <p className="text-sm text-muted">{t('目标数据库为空，安装将创建所选形态需要的表和初始配置。')}</p>}
            </>}
          </>}
          {current === 'admin' && <>
            <p className="-mt-2 text-base text-muted">{t('创建首个管理员账号，用于登录管理后台。')}</p>
            <AppField required name="site_name" label={t('站点名称')} onFieldChange={revalidateEditedField}><Input maxLength={64} /></AppField>
            <AppField required name="admin_username" label={t('管理员账号')} onFieldChange={revalidateEditedField}><Input maxLength={64} autoComplete="username" /></AppField>
            <AppField required name="admin_email" label={t('管理员邮箱')} onFieldChange={revalidateEditedField}><Input type="email" autoComplete="email" /></AppField>
            <AppField required name="admin_password" label={t('管理员密码')} hint={t('12–128 个字符；请使用独立且足够长的密码。')} onFieldChange={revalidateEditedField}><Input type="password" maxLength={128} autoComplete="new-password" /></AppField>
          </>}
          {current === 'confirm' && <>
            <p className="-mt-3 text-base text-muted">{t('请核对以下信息。完成安装后，运行形态将固定。')}</p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-8 gap-y-5 border-y border-line py-5 text-base">
              <dt className="text-muted">{t('站点')}</dt><dd className="break-words text-ink">{input.site_name}</dd>
              <dt className="text-muted">{t('形态')}</dt><dd className="text-ink">{input.profile === 'web-platform' ? t('多用户平台') : t('单机模式')}</dd>
              <dt className="text-muted">{t('数据库')}</dt><dd className="break-words text-ink">{DRIVERS[input.database.driver]}{check && ` · ${check.database_name}`}</dd>
              {input.profile === 'web-platform' && <><dt className="text-muted">{t('管理员')}</dt><dd className="break-words text-ink">{input.admin_username}</dd></>}
            </dl>
            {input.reset_database && <p role="alert" className="text-sm text-danger">{t('你已确认清空 {{name}} 中的现有表、视图及数据，再初始化安装。', { name: input.database_confirmation })}</p>}
            <p className="text-sm leading-relaxed text-muted">{t('安装记录、连接配置和密钥保存在服务器私有数据目录。重启、更新或替换容器时保留此目录，即可自动恢复。仅服务器管理员停服删除 install.lock 并重启后，才能重新进入安装向导。')}</p>
          </>}
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-5">
            {step > 0 && <Button type="button" variant="ghost" className="me-auto h-11" disabled={complete.isPending}
              onClick={() => { setStep(value => value - 1); complete.reset(); }}>
              <ArrowLeft size={15} aria-hidden="true" />{t('上一步')}
            </Button>}
            {needsTest ? <Button key="install-test" type="button" className="h-11" pending={verify.isPending} onClick={testConnection}>
              {!verify.isPending && <PlugZap size={16} aria-hidden="true" />}{t('测试连接')}
            </Button> : last ? <Button key="install-finish" type="submit" className="h-11" pending={complete.isPending}>
              {t('完成安装')}<ArrowRight size={15} aria-hidden="true" />
            </Button> : <Button key="install-next" type="button" className="h-11"
              disabled={!profiles.length || complete.isPending || (current === 'credentials' && (status.isError || status.isPending)) || (current === 'database' && !canContinue)}
              onClick={() => void advance()}>
              {t('下一步')}<ArrowRight size={15} aria-hidden="true" />
            </Button>}
          </div>
        </AppForm>
      </>}
        </div>
      </div>
    </div>
  </main>;
}

function DatabaseFields({ database, onEdit, onUpdate }: {
  database: WizardDatabase;
  onEdit: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  onUpdate: (patch: Partial<WizardDatabase>) => void;
}) {
  useLocale();
  const sqlite = database.driver === 'sqlite';
  const tlsHintID = useId();
  const tlsHint = database.tls_verify
    ? t('校验证书与主机名。使用私有 CA 时，请将其加入服务器和备份工具的信任库。')
    : database.tls
      ? t('此模式不校验证书，仅适用于可信网络。')
      : t('远程连接建议选择“加密并验证”，以校验证书和主机名。');

  return <>
    <p className="-mt-3 text-base text-muted">{t('在线部署推荐 MySQL 或 PostgreSQL，本机试用可选 SQLite。')}</p>
    <AppControllerField<WizardValues> name="database.driver" required label={t('数据库类型')}>
      {({ onChange, value, ...field }) => <RadioGroup {...field} value={String(value)}
        className="grid grid-cols-3 gap-2 max-[360px]:grid-cols-1"
        onValueChange={driver => {
          onChange(driver);
          onUpdate(defaults(driver as WizardDatabase['driver']));
        }}>
        {Object.entries(DRIVERS).map(([driver, label]) =>
          <RadioGroupItem key={driver} value={driver} itemLabel={label} className="min-w-0 justify-center gap-1 px-1 py-2.5 sm:gap-2">
            {label}
          </RadioGroupItem>)}
      </RadioGroup>}
    </AppControllerField>
    {sqlite ? <p className="text-base text-muted">{t('数据库文件将保存在服务器私有数据目录下的 unicore.db。')}</p> : <>
      <FormGrid className="sm:grid-cols-[minmax(0,1fr)_10rem]">
        <AppField required name="database.host" label={t('主机地址')} onFieldChange={onEdit}>
          <Input maxLength={253} />
        </AppField>
        <AppField required name="database.port" label={t('端口')} className="w-full max-w-[10rem]" rules={{ valueAsNumber: true }} onFieldChange={onEdit}>
          <Input type="number" min={1} max={65535} />
        </AppField>
        <AppField required name="database.name" label={t('数据库名')} onFieldChange={onEdit}>
          <Input maxLength={63} />
        </AppField>
        <AppControllerField<WizardValues> name="database.tls" label={t('TLS 加密')} className="w-full max-w-[10rem]">
          {field => <SimpleSelect {...field} aria-describedby={[tlsHintID, field['aria-describedby']].filter(Boolean).join(' ')}
            value={database.tls_verify ? 'verify' : field.value ? 'on' : 'off'}
            onChange={value => {
              field.onChange(value !== 'off');
              onUpdate({ tls: value !== 'off', tls_verify: value === 'verify' });
            }}
            options={[
              { value: 'off', label: t('不加密') },
              { value: 'on', label: t('仅加密') },
              { value: 'verify', label: t('加密并验证') },
            ]} />}
        </AppControllerField>
      </FormGrid>
      <FormGrid>
        <AppField required name="database.username" label={t('用户名')} onFieldChange={onEdit}>
          <Input maxLength={128} autoComplete="off" />
        </AppField>
        <AppField name="database.password" label={t('密码')} onFieldChange={onEdit}>
          <Input strength={false} type="password" maxLength={1024} autoComplete="new-password" />
        </AppField>
      </FormGrid>
      <div className="flex items-start gap-2 text-sm leading-5 text-muted">
        <LockKeyhole size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p>{t('请先创建专用数据库并为账号授权。测试连接不会清空数据。')}{database.driver === 'postgres' && t(' PostgreSQL 使用独占的 public schema。')}</p>
          <p id={tlsHintID}>{tlsHint}</p>
        </div>
      </div>
    </>}
  </>;
}
