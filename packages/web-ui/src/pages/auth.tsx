// Author: yunnuo <ymz@ebox.vip>
// Description: Linked authentication pages with shared forms, confirmed passwords and real email recovery.
import { FloatingError } from '@unicore/ui/message';
import { t, useLocale, defineMessages } from '../i18n';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, Navigate, useRouter, useRouterState } from '@tanstack/react-router';
import { ArrowRight, Building2, Check, CheckCircle2, KeyRound, Mail, MailWarning, MailX, UserRoundX } from 'lucide-react';
import { AppError, validate, type EmailChallenge, type WebClient } from '@unicore/sdk';
import { useRouteSearch, useSessionNotice, type PageProps } from '../router';
import { workspaceHomePath } from '../shell-tools';
import { AccountArtwork, type AccountScene } from '../components/public-artwork';
import { BrandLockup } from '../brand';
import { LanguageControl } from '../client-controls';
import { HumanCheck, type HumanCheckProvider } from '../human-check';
import { Alert, Button, Input, buttonVariants } from '@unicore/ui';
import { AppField, AppForm, useAppForm } from '@unicore/form';
import { AppOTPField } from '@unicore/form/fields';
import { cn } from '@unicore/ui/cn';
import './auth.css';

type Mode = 'login' | 'email' | 'register' | 'forgot' | 'resend';
type AuthValues = { username: string; email: string; phone: string; password: string; confirm_password: string; code: string; captcha_answer: string };
const AUTH_PATHS: Record<Mode, string> = { login: '/login', register: '/register', forgot: '/forgot-password', email: '/email-login', resend: '/resend-verification' };
const EMPTY_AUTH: AuthValues = { username: '', email: '', phone: '', password: '', confirm_password: '', code: '', captcha_answer: '' };
const AUTH_MESSAGES = defineMessages({
  invalid: '请检查表单输入',
  mismatch: '两次输入的密码不一致',
  confirmation: '请再次输入密码',
  password: '密码长度为 12–128 个字符',
  captcha: '请输入 6 位图形验证码',
  codeEmpty: '请输入 6 位邮箱验证码',
  phone: '请输入有效的手机号',
  accountRequired: '请输入账号或邮箱',
  passwordRequired: '请输入密码',
  usernameRequired: '请输入用户名',
  emailRequired: '请输入邮箱',
  usernameFormat: '3–64 位，以字母或数字开头，可含 _ . -',
});
const USERNAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/;

function modeForPath(pathname: string): Mode {
  return (Object.keys(AUTH_PATHS) as Mode[]).find(mode => AUTH_PATHS[mode] === pathname) ?? (pathname === '/registration-success' ? 'register' : 'login');
}

function authHomeHref(metadata: PageProps['metadata']): string | undefined {
  return metadata.identity_realm !== 'administrator' && metadata.home_enabled ? '/' : undefined;
}

export function LoginPage({ client, metadata, refresh }: PageProps) {
  const notice = useSessionNotice();
  if (!client.web) return null;
  const homeHref = authHomeHref(metadata);
  const administrator = metadata.identity_realm === 'administrator';
  if (metadata.mfa_pending) return <MFAFlow web={client.web} siteName={metadata.site_name} homeHref={homeHref} onDone={refresh} />;
  if (metadata.current_user) return <Navigate to={administrator ? '/' : (workspaceHomePath(metadata) || '/workspace')} replace />;
  return <AuthFlow web={client.web} siteName={metadata.site_name} homeHref={homeHref} administrator={administrator} notice={notice} onDone={refresh} />;
}

export function VerifyEmailPage({ client, metadata, refresh }: PageProps) {
  if (!client.web) return null;
  return <TokenFlow kind="verify" web={client.web} siteName={metadata.site_name} homeHref={authHomeHref(metadata)} onDone={refresh} />;
}

export function ResetPasswordPage({ client, metadata, refresh }: PageProps) {
  if (!client.web) return null;
  return <TokenFlow kind="reset" web={client.web} siteName={metadata.site_name} homeHref={authHomeHref(metadata)} onDone={refresh} />;
}

function AuthLink({ children, to, onNavigate, disabled = false, secondary = false }: { children: ReactNode; to: string; onNavigate?: () => void; disabled?: boolean; secondary?: boolean }) {
  const className = secondary ? cn(buttonVariants({ variant: 'secondary' }), 'mt-5 w-full') : 'inline-flex items-center gap-1 font-medium text-accent underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus';
  if (disabled) return <span aria-disabled="true" className={cn(className, 'opacity-50')}>{children}</span>;
  return <Link to={to} className={className} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) onNavigate?.(); }}>{children}</Link>;
}

/** Shared auth canvas: one card owns the brand/controls header and the split scene/form body. */
function AuthLayout({ siteName, homeHref, scene, caption, steps, current = 0, children }: {
  siteName: string; homeHref?: string; scene: AccountScene; caption: string; steps?: string[]; current?: number; children: ReactNode;
}) {
  return <main className="account-panel relative m-auto flex w-full min-w-0 max-w-lg flex-col gap-7 rounded-3xl border border-line bg-surface px-4 py-6 sm:px-8 md:max-w-[min(66rem,88vw)] md:gap-0 md:overflow-hidden md:p-0">
    <header className="flex min-w-0 items-center justify-between gap-4 md:absolute md:inset-x-0 md:top-0 md:z-20 md:px-6 md:py-4">
      <div className="flow-brand min-w-0 text-xl font-medium text-ink">
        {homeHref
          ? <a href={homeHref} aria-label={siteName} className="block rounded-lg focus-visible:ring-2 focus-visible:ring-focus"><BrandLockup name={siteName} size={32} /></a>
          : <BrandLockup name={siteName} size={32} />}
      </div>
      <LanguageControl />
    </header>
    <div className="grid min-w-0 items-stretch gap-6 md:min-h-[min(48rem,66dvh)] md:grid-cols-[40%_minmax(0,1fr)] md:gap-0">
      <aside className={cn('account-scene min-w-0 flex-col justify-center gap-5 md:flex md:pb-8 md:pt-24', !steps && 'hidden')}>
        <div className="hidden md:block"><AccountArtwork scene={scene} /></div>
        {steps ? <ol aria-label={caption} className="flex flex-wrap items-center gap-x-4 gap-y-2 md:flex-col md:items-start md:gap-4 md:self-center">
          {steps.map((label, index) => <li key={label} aria-current={index === current ? 'step' : undefined}
            className={cn('flex items-center gap-2 text-sm md:gap-3 md:text-base', index === current ? 'font-medium text-ink' : 'text-muted')}>
            <span aria-hidden="true" className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-sm tabular-nums',
              index < current ? 'border-primary-line bg-surface text-accent' : index === current ? 'border-accent bg-accent text-on-primary' : 'border-line-strong')}>
              {index < current ? <Check size={14} /> : index + 1}
            </span>{label}
          </li>)}
        </ol> : caption ? <p className="text-center text-base font-medium text-muted">{caption}</p> : null}
      </aside>
      <div className="flex min-w-0 flex-col justify-center md:px-8 md:pb-8 md:pt-24 lg:px-12 lg:pb-10 lg:pt-24">
        <div className="mx-auto flex w-full min-w-0 max-w-[26rem] flex-col md:max-w-[22.5rem]">
          {children}
        </div>
      </div>
    </div>
  </main>;
}

function AuthHeading({ title, description, complete = false }: { title: string; description: string; complete?: boolean }) {
  return <header className="mb-6 flex flex-col items-center gap-2 text-center">
    {complete && <CheckCircle2 size={36} className="mb-2 text-success" aria-hidden="true" />}
    <h1 tabIndex={-1} className="text-2xl font-semibold text-ink outline-none [overflow-wrap:anywhere]">{title}</h1>
    {description && <p role={complete ? 'status' : undefined} className="text-base leading-relaxed text-muted">{description}</p>}
  </header>;
}

/** Closed-flow notice: a branded, centered status tile instead of an inert gray strip. */
function ClosedNotice({ icon, message }: { icon: ReactNode; message: string }) {
  return <div role="status" className="mb-5 flex flex-col items-center gap-3 rounded-2xl border border-primary-line bg-primary-soft px-5 py-6 text-center shadow-tint">
    <span className="flex size-11 items-center justify-center rounded-xl border border-primary-line/70 bg-surface text-accent shadow-tint">{icon}</span>
    <p className="text-sm leading-6 text-ink">{message}</p>
  </div>;
}

function passwordErrors(password: string, confirmation: string): Record<string, string> {
  const fields: Record<string, string> = {};
  if (Array.from(password).length < 12 || new TextEncoder().encode(password).length > 128) fields.password = AUTH_MESSAGES.password;
  if (!confirmation) fields.confirm_password = AUTH_MESSAGES.confirmation;
  else if (password !== confirmation) fields.confirm_password = AUTH_MESSAGES.mismatch;
  return fields;
}

function AuthFlow({ administrator = false, web, siteName, homeHref, onDone, notice }: { administrator?: boolean; web: WebClient; siteName: string; homeHref?: string; onDone: () => void; notice?: string }) {
  useLocale();
  const router = useRouter();
  const location = useRouterState({ select: state => state.location });
  const mode = administrator && (location.pathname === '/register' || location.pathname === '/registration-success') ? 'login' : modeForPath(location.pathname);
  const search = useRouteSearch<{ oidc: string; state: string }>();
  const bindState = !administrator && mode === 'login' && search.oidc === 'bind' && search.state?.length === 43 ? search.state : '';
  const successKind = 'authSuccess' in location.state ? location.state.authSuccess : undefined;
  const registrationSuccess = location.pathname === '/registration-success' && (successKind === 'registered' || successKind === 'verified');
  const generation = useRef({ path: location.pathname, value: 0 });
  if (generation.current.path !== location.pathname) generation.current = { path: location.pathname, value: generation.current.value + 1 };
  const [challenge, setChallenge] = useState<EmailChallenge>();
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [done, setDone] = useState(false);
  const policy = useQuery({ queryKey: ['auth-policy'], queryFn: () => web.authPolicy() });
  // Password recovery proves identity with the mailed code, so it never asks for an image captcha.
  const needsCaptcha = !challenge && mode !== 'forgot' && (mode === 'register' || mode === 'resend' ? policy.data?.register_captcha : policy.data?.login_captcha);
  // Click-through human verification guards user login, email-code login and registration.
  const humanRequired = !challenge && mode !== 'forgot' && !administrator && !!policy.data?.human_check_enabled;
  const humanWidget = { provider: (policy.data?.human_check_provider ?? 'turnstile') as HumanCheckProvider, siteKey: policy.data?.human_check_site_key ?? '', region: policy.data?.human_check_region ?? '', prefix: policy.data?.human_check_prefix ?? '' };
  const [humanToken, setHumanToken] = useState({ token: '', randstr: '' });
  const [humanReset, setHumanReset] = useState(0);
  const onHumanToken = useCallback((token: string, randstr: string) => setHumanToken({ token, randstr }), []);
  useEffect(() => { setHumanToken({ token: '', randstr: '' }); }, [mode]);
  const humanFields = () => humanToken.token ? { human_check_token: humanToken.token, human_check_randstr: humanToken.randstr } : {};
  const captcha = useQuery({ queryKey: ['account-captcha', mode, !!challenge], queryFn: () => web.captcha(), enabled: !!needsCaptcha && !registrationSuccess, staleTime: 0, gcTime: 0 });
  useEffect(() => { if (retryAt <= Date.now()) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [retryAt]);
  useEffect(() => { if (location.pathname === '/registration-success' && !registrationSuccess) void router.navigate({ to: '/register', replace: true }); }, [location.pathname, registrationSuccess, router]);
  const purpose = mode === 'email' ? 'login' : mode === 'forgot' ? 'reset' : 'verify';
  const retry = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const form = useAppForm<AuthValues>({ defaultValues: EMPTY_AUTH, onSubmit: async raw => {
    const values = { ...raw, username: raw.username.trim(), email: raw.email.trim().toLowerCase() };
    const graphic = { captcha_id: captcha.data?.id ?? '', captcha_answer: values.captcha_answer };
    let fields: Record<string, string>;
    if (challenge) fields = validate('EmailCodeInput', { challenge_id: challenge.challenge_id, code: values.code, password: purpose === 'reset' ? values.password : '' });
    else if (mode === 'login') fields = validate('LoginInput', { username: values.username, password: values.password, ...graphic });
    else if (mode === 'register') fields = validate('RegisterInput', { username: values.username, email: values.email, password: values.password, phone: values.phone.trim(), ...graphic });
    else if (mode === 'forgot') fields = validate('EmailRequest', { email: values.email });
    else fields = validate('EmailRequest', { email: values.email, ...graphic });
    if ((!challenge && mode === 'register') || (challenge && purpose === 'reset')) Object.assign(fields, passwordErrors(values.password, values.confirm_password));
    if (mode === 'register' && policy.data?.phone_required && !/^\+?[0-9]{5,20}$/.test(values.phone.trim())) fields.phone = AUTH_MESSAGES.phone;
    if (needsCaptcha && !/^[0-9]{6}$/.test(values.captcha_answer)) fields.captcha_answer = AUTH_MESSAGES.captcha;
    // Empty required fields read like a sentence; broken values keep the contract wording.
    if (!challenge) {
      if (mode === 'login' || mode === 'register') {
        if (!values.username) fields.username = mode === 'login' ? AUTH_MESSAGES.accountRequired : AUTH_MESSAGES.usernameRequired;
        if (!values.password) fields.password = AUTH_MESSAGES.passwordRequired;
      }
      if (mode === 'register' && values.username && !USERNAME_PATTERN.test(values.username)) fields.username = AUTH_MESSAGES.usernameFormat;
      if (mode !== 'login' && !values.email) fields.email = AUTH_MESSAGES.emailRequired;
    } else if (!values.code) fields.code = AUTH_MESSAGES.codeEmpty;
    form.clearErrors();
    if (Object.keys(fields).length) { form.applyServerError(new AppError('INVALID_INPUT', AUTH_MESSAGES.invalid, '', fields)); return; }
    await submit.mutateAsync().catch(() => {});
  } });
  function applyAuthError(error: unknown) {
    // The auth API can identify this field by code without a fields entry.
    const mapped = needsCaptcha && error instanceof AppError && error.code === 'CAPTCHA_INVALID'
      ? new AppError(error.code, error.message, error.requestId, { ...error.fields, captcha_answer: error.fields.captcha_answer || error.message })
      : error;
    form.applyServerError(mapped);
  }
  const values = form.watch();
  function registrationPasswordMessage(name: 'password' | 'confirm_password') {
    const current = form.getValues();
    return current[name] ? passwordErrors(current.password, current.confirm_password)[name] : undefined;
  }
  function validateRegistrationPassword(name: 'password' | 'confirm_password') {
    const message = registrationPasswordMessage(name);
    if (message) form.setError(name, { type: 'password-rule', message });
    else form.clearErrors(name);
  }
  function blurValidate(event: React.SyntheticEvent<HTMLFormElement>) {
    if (mode !== 'register' || challenge || !(event.target instanceof HTMLInputElement)) return;
    const name = event.target.name;
    if (name === 'username') {
      const value = event.target.value.trim();
      if (value && !USERNAME_PATTERN.test(value)) form.setError('username', { type: 'validate', message: t(AUTH_MESSAGES.usernameFormat) });
      else if (form.getFieldState('username').error?.type === 'validate') form.clearErrors('username');
      return;
    }
    if (name !== 'password' && name !== 'confirm_password') return;
    if (event.type !== 'blur') return;
    validateRegistrationPassword(name);
    if (name === 'password' && (form.formState.touchedFields.confirm_password || form.getFieldState('confirm_password').error)) validateRegistrationPassword('confirm_password');
  }
  function clearSecrets() { form.setValue('password', ''); form.setValue('confirm_password', ''); form.setValue('captcha_answer', ''); }
  function acceptChallenge(result: EmailChallenge) {
    setChallenge(result); setRetryAt(Date.now() + result.retry_after * 1000); setNow(Date.now()); form.setValue('code', ''); clearSecrets(); form.clearErrors();
  }
  const submit = useMutation({
    mutationFn: async () => {
      const version = generation.current.value;
      const current = { ...form.getValues(), username: form.getValues('username').trim(), email: form.getValues('email').trim().toLowerCase() };
      const graphic = { captcha_id: captcha.data?.id ?? '', captcha_answer: current.captcha_answer };
      let result: EmailChallenge | null = null;
      if (mode === 'login') await web.login({ username: current.username, password: current.password, ...graphic, ...humanFields() });
      else if (challenge) await web.completeCode(purpose, { challenge_id: challenge.challenge_id, code: current.code, password: purpose === 'reset' ? current.password : '' });
      else if (mode === 'register') { const response = await web.registerCode({ username: current.username, email: current.email, password: current.password, phone: current.phone.trim(), ...graphic, ...humanFields() }); result = response.registration_complete ? null : response; }
      else if (mode === 'forgot') result = await web.requestCode(purpose, { email: current.email });
      else result = await web.requestCode(purpose, { email: current.email, ...graphic, ...humanFields() });
      return { result, version };
    },
    onSuccess: ({ result, version }) => {
      if (version !== generation.current.value) return;
      clearSecrets();
      if (mode === 'login' || (challenge && mode === 'email')) {
        onDone();
        // The OAuth consent wall renders at /authorize: refresh lifts it in
        // place instead of navigating away and dropping the request parameters.
        if (location.pathname !== '/authorize') void router.navigate({ to: administrator ? '/' : '/workspace' });
        return;
      }
      if (result) acceptChallenge(result);
      else if (mode === 'register') {
        setChallenge(undefined); form.setValue('code', '');
        void router.navigate({ to: '/registration-success', replace: true, state: previous => ({ ...previous, authSuccess: challenge ? 'verified' : 'registered' }) });
      } else { setDone(true); setChallenge(undefined); form.setValue('code', ''); }
    },
    onError: error => {
      applyAuthError(error);
      if (administrator && error instanceof AppError && error.code === 'PERMISSION_DENIED') {
        form.setError('root', { type: 'server', message: t('此账号没有管理工作台访问权限，请从用户入口登录。') });
      }
      if (needsCaptcha) { form.setValue('captcha_answer', ''); void captcha.refetch(); }
      if (error instanceof AppError && error.code === 'HUMAN_CHECK_FAILED') setHumanReset(value => value + 1);
    },
  });
  const sendReset = useMutation({
    mutationFn: async () => {
      const current = { ...form.getValues(), username: form.getValues('username').trim(), email: form.getValues('email').trim().toLowerCase() };
      const graphic = { captcha_id: captcha.data?.id ?? '', captcha_answer: current.captcha_answer };
      const version = generation.current.value;
      return { result: await web.requestCode('reset', { email: current.email, ...graphic }), version };
    },
    onSuccess: ({ result, version }) => { if (version === generation.current.value) acceptChallenge(result); },
    onError: error => { applyAuthError(error); if (needsCaptcha) { form.setValue('captcha_answer', ''); void captcha.refetch(); } },
  });
  const busy = submit.isPending || sendReset.isPending;
  useEffect(() => {
    setChallenge(undefined); setDone(false); setRetryAt(0); clearSecrets(); form.setValue('code', ''); form.clearErrors(); submit.reset(); sendReset.reset();
    // URL changes own the flow; language/theme changes must preserve form drafts.
  }, [mode]);
  function beforeNavigation() { clearSecrets(); setDone(false); form.clearErrors(); }
  function requestReset() {
    const current = { ...form.getValues(), username: form.getValues('username').trim(), email: form.getValues('email').trim().toLowerCase() };
    const fields = validate('EmailRequest', { email: current.email });
    if (!current.email) fields.email = AUTH_MESSAGES.emailRequired;
    form.clearErrors();
    if (Object.keys(fields).length) { form.applyServerError(new AppError('INVALID_INPUT', AUTH_MESSAGES.invalid, '', fields)); return; }
    // The server revokes the previous challenge and queued mail before issuing the new code.
    sendReset.mutate();
  }
  const complete = done || registrationSuccess;
  const titles: Record<Mode, string> = { login: administrator ? t('管理员登录 · {{v0}}', { v0: siteName }) : t('登录 {{v0}}', { v0: siteName }), email: t('邮箱验证码登录'), register: t('创建账号'), forgot: t('找回密码'), resend: t('重新验证邮箱') };
  const title = registrationSuccess ? t('注册成功') : done ? purpose === 'reset' ? t('密码已重置') : t('邮箱验证成功') : challenge ? purpose === 'verify' ? t('验证邮箱') : purpose === 'reset' ? t('设置新密码') : t('输入登录验证码') : titles[mode];
  const registrationClosed = mode === 'register' && !!policy.data && !policy.data.registration_enabled && !registrationSuccess;
  const resetClosed = mode === 'forgot' && !!policy.data && !policy.data.reset_enabled;
  // Direct visits to gated flows read a notice instead of a form the server would refuse.
  const emailLoginClosed = mode === 'email' && !!policy.data && !policy.data.email_login_enabled;
  const resendClosed = mode === 'resend' && !!policy.data && (!policy.data.registration_enabled || !policy.data.email_verification_required);
  const closed = registrationClosed || resetClosed || emailLoginClosed || resendClosed;
  const labels: Record<Mode, string> = { login: t('登录工作空间'), email: t('发送登录验证码'), register: policy.data?.email_verification_required ? t('注册并验证邮箱') : t('注册'), forgot: t('发送重置验证码'), resend: t('发送邮箱验证码') };
  const error = submit.error ?? sendReset.error;
  useEffect(() => {
    // Mutation callbacks run while the fieldset can still be disabled. Focus
    // after that state has committed, rather than racing a disabled input.
    if (busy || !(error instanceof AppError)) return;
    const field = needsCaptcha && error.code === 'CAPTCHA_INVALID' ? 'captcha_answer' : Object.keys(error.fields).find(name => Object.hasOwn(EMPTY_AUTH, name));
    if (field) form.setFocus(field as keyof AuthValues);
  }, [busy, error, needsCaptcha]);
  const recovery = mode === 'forgot';
  const registration = mode === 'register';
  const scene = complete ? 'done' : challenge || mode === 'resend' || mode === 'email' ? 'mail'
    : recovery ? 'recover' : registration ? 'register' : administrator ? 'secure' : 'account';
  const steps = registration && !registrationClosed && !complete
    ? [t('填写资料'), ...(policy.data?.email_verification_required ? [t('验证邮箱')] : []), t('完成注册')]
    : recovery && !resetClosed && !complete ? [t('输入邮箱'), t('设置新密码')] : undefined;
  const caption = registrationClosed ? '' : registration ? t('注册步骤') : recovery ? t('账户恢复') : administrator ? t('管理控制台') : t('用户工作空间');
  const closedMessage = registrationClosed ? t('注册暂未开放，请联系管理员获取账号。') : resetClosed ? t('本站暂未开放邮件找回密码，请联系管理员协助恢复账号。') : emailLoginClosed ? t('本站暂未开放邮箱验证码登录，请使用账号密码登录。') : t('本站暂未开启注册邮箱验证，无需重发验证邮件。');
  const ClosedIcon = registrationClosed ? UserRoundX : resetClosed ? KeyRound : emailLoginClosed ? MailX : MailWarning;
  const description = registrationSuccess
    ? successKind === 'verified' ? t('邮箱验证成功，现在可以登录。') : t('账号已创建，现在可以登录。')
    : done ? purpose === 'reset' ? t('密码已更新，旧会话已退出。') : t('邮箱验证成功，现在可以登录。')
    : challenge ? t('输入邮件中的 6 位验证码以继续。')
    : recovery ? t('通过注册邮箱验证身份，重新设置登录密码。')
    : registration ? t('填写账号信息，创建属于你的工作空间。')
    : mode === 'resend' ? t('输入注册时使用的邮箱，重新获取验证码。')
    : mode === 'email' ? t('输入账号绑定的邮箱，获取登录验证码。')
    : administrator ? t('使用具有管理权限的账号登录。') : t('使用账号或邮箱，继续你的工作。');
  const loadError = policy.error ?? (needsCaptcha ? captcha.error : null);
  return <AuthLayout siteName={siteName} homeHref={homeHref} scene={scene} caption={caption} steps={steps} current={challenge ? 1 : 0}>
    <AuthHeading title={title} description={closed ? '' : description} complete={complete} />
    {notice && !complete && <p role="status" className="mb-4 rounded-xl bg-primary-soft px-4 py-3 text-sm text-ink">{t(notice)}</p>}
    {loadError && !complete && !closed && <FloatingError action={<Button type="button" variant="secondary" size="sm" pending={policy.isFetching || captcha.isFetching} onClick={() => { void policy.refetch(); if (needsCaptcha) void captcha.refetch(); }}>{t('重试')}</Button>}>{t(loadError.message)}</FloatingError>}
    {bindState && !complete && <BindLoginCard web={web} state={bindState} onDone={onDone} />}
    {complete ? <div className="flex flex-col items-center gap-6">
      <Link to="/login" replace onClick={beforeNavigation} className={cn(buttonVariants(), 'h-11 w-full')}>{t('返回登录')}<ArrowRight size={17} aria-hidden="true" /></Link>
    </div> : <>
      {closed ? <ClosedNotice icon={<ClosedIcon size={22} aria-hidden="true" />} message={closedMessage} /> :
        <AppForm form={form} requiredMode="optional" className="flex flex-col gap-4 [&_[data-app-field]_input]:h-11 [&_button[aria-pressed]]:h-11" onBlur={blurValidate}>
          {/* Non-field auth errors render through the AppForm floating notice; field-carrying
              errors (duplicate account) surface inline next to their controls. */}
          <fieldset disabled={busy} className="contents">
            {!challenge && (mode === 'login' || mode === 'register') && <AppField<AuthValues> name="username" label={mode === 'login' ? t('账号或邮箱') : t('账号')}
              rules={{ validate: value => mode !== 'register' || !value || USERNAME_PATTERN.test(String(value).trim()) || t(AUTH_MESSAGES.usernameFormat) }}>
              <Input required autoComplete="username" maxLength={mode === 'register' ? 64 : 254} placeholder={mode === 'login' ? t('用户名或邮箱') : t('字母或数字开头，可含 _ . -')} />
            </AppField>}
            {!challenge && mode !== 'login' && <AppField<AuthValues> name="email" label={t('邮箱')}>
              <Input type="email" required autoComplete="email" maxLength={254} placeholder="name@example.com" />
            </AppField>}
            {!challenge && mode === 'register' && policy.data?.phone_required && <AppField<AuthValues> name="phone" label={t('手机号')}>
              <Input type="tel" inputMode="tel" required autoComplete="tel" maxLength={21} placeholder={t('请输入手机号')} />
            </AppField>}
            {!challenge && (mode === 'login' || mode === 'register') && <AppField<AuthValues> name="password" label={t('密码')}
              rules={{ validate: () => mode !== 'register' || registrationPasswordMessage('password') || true }}>
              <Input type="password" key={mode} required autoComplete={mode === 'login' ? 'current-password' : 'new-password'} maxLength={128} placeholder={mode === 'register' ? t('至少 12 个字符') : t('请输入密码')} />
            </AppField>}
            {!challenge && mode === 'register' && <AppField<AuthValues> name="confirm_password" label={t('确认密码')}
              rules={{ validate: () => registrationPasswordMessage('confirm_password') || true }}>
              <Input type="password" required autoComplete="new-password" maxLength={128} placeholder={t('再次输入密码')} />
            </AppField>}
            {challenge && recovery && <div className="flex items-center justify-between gap-3 text-base">
              <span className="min-w-0 [overflow-wrap:anywhere]">{values.email.trim()}</span>
              <button type="button" className="shrink-0 font-medium text-accent hover:underline" onClick={() => {
                setChallenge(undefined); clearSecrets(); form.setValue('code', ''); form.clearErrors(); submit.reset(); sendReset.reset();
                requestAnimationFrame(() => form.setFocus('email'));
              }}>{t('更换邮箱')}</button>
            </div>}
            {challenge && <div className="flex items-start gap-3">
              <AppOTPField<AuthValues> name="code" className="flex-1" label={t('邮箱验证码')} />
              {mode === 'forgot' && <Button type="button" variant="secondary" aria-label={t('发送重置验证码')} className="mt-[calc(var(--font-12)*1.5+var(--space-unit)*12)] h-12 shrink-0 px-2" pending={sendReset.isPending} disabled={retry > 0 || policy.isPending} onClick={requestReset}>{retry > 0 ? t('{{v0}} 秒后重发', { v0: retry }) : t('发送验证码')}</Button>}
            </div>}
            {challenge && <p className="-mt-1 text-xs leading-5 text-muted">{t('若账号符合条件，验证码将发送至该邮箱。请检查收件箱或垃圾邮件。')}</p>}
            {challenge && purpose === 'reset' && <>
              <AppField<AuthValues> name="password" label={t('新密码')}><Input type="password" required autoComplete="new-password" maxLength={128} placeholder={t('至少 12 个字符')} /></AppField>
              <AppField<AuthValues> name="confirm_password" label={t('确认新密码')}><Input type="password" required autoComplete="new-password" maxLength={128} placeholder={t('再次输入新密码')} /></AppField>
              <p className="-mt-1 text-xs leading-5 text-muted">{t('修改后所有设备上的旧会话都会退出。')}</p>
            </>}
            {needsCaptcha && <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-start gap-3">
              <AppField<AuthValues> name="captcha_answer" label={t('图形验证码')}>
                <Input required inputMode="numeric" autoComplete="off" minLength={6} maxLength={6} placeholder={t('6 位数字')} />
              </AppField>
              <button type="button" aria-label={t('刷新验证码')} disabled={captcha.isFetching} onClick={() => { form.setValue('captcha_answer', ''); void captcha.refetch(); }} className="mt-[calc(var(--font-12)*1.5+var(--space-unit)*6)] flex h-11 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-50">{captcha.data && !captcha.isFetching && <img src={captcha.data.image} alt={t('六位数字验证码，点击刷新')} />}</button>
            </div>}
            {humanRequired && <HumanCheck widget={humanWidget} required token={humanToken.token} onToken={onHumanToken} resetSignal={humanReset} />}
            <Button type="submit" className="mt-1 h-11 w-full" pending={submit.isPending} disabled={policy.isPending || humanRequired && !humanToken.token || !!needsCaptcha && (captcha.isFetching || !captcha.data)}>
              {challenge ? purpose === 'reset' ? t('保存新密码') : purpose === 'verify' ? t('确认验证邮箱') : t('验证并登录') : labels[mode]}
              {!submit.isPending && <ArrowRight size={16} aria-hidden="true" />}
            </Button>
            {challenge && mode !== 'forgot' && <button type="button" className="text-center text-sm font-medium text-accent disabled:opacity-50" disabled={retry > 0} onClick={() => { setChallenge(undefined); form.setValue('code', ''); form.setValue('captcha_answer', ''); form.clearErrors(); submit.reset(); }}>{retry > 0 ? t('{{v0}} 秒后可重新获取', { v0: retry }) : t('重新获取验证码')}</button>}
          </fieldset>
        </AppForm>}
      <div className="mt-5 text-base">
        {mode === 'login' ? <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {!administrator ? <span className="text-muted">{t('没有账号？')} <AuthLink to="/register" disabled={busy} onNavigate={beforeNavigation}>{t('注册账号')}</AuthLink></span> : <a href="/login" className="font-medium text-accent underline-offset-4 hover:underline">{t('前往用户登录')}</a>}
          <AuthLink to="/forgot-password" disabled={busy} onNavigate={beforeNavigation}>{t('找回密码')}</AuthLink>
        </div> : <p className="text-center text-muted">{mode === 'register' ? t('已有账号？') : ''} <AuthLink to="/login" disabled={busy} onNavigate={beforeNavigation}>{t('返回登录')}</AuthLink></p>}
      </div>
      {mode === 'login' && policy.data?.email_login_enabled && <AuthLink to="/email-login" secondary disabled={busy} onNavigate={beforeNavigation}>
        <Mail size={16} aria-hidden="true" />{t('邮箱验证码登录')}
      </AuthLink>}
      {mode === 'login' && <EnterpriseLoginBlock web={web} suppressError={!!loadError} />}
    </>}
  </AuthLayout>;
}

/** One-shot bind offer: the enterprise identity matches a local account, so a local
 *  password proof links it and signs in; the offer expires with its 5-minute flow. */
function BindLoginCard({ web, state, onDone }: { web: WebClient; state: string; onDone: () => void }) {
  useLocale();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      await web.oidcBindLogin({ state, email: email.trim(), password });
      onDone();
    } catch (e) {
      setError(t((e as AppError).message));
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="mb-5 flex flex-col gap-3 rounded-xl border border-primary-line bg-primary-soft p-4 text-start [&_button[aria-pressed]]:h-11 [&_input]:h-11">
    <div>
      <strong className="text-sm font-semibold text-ink">{t('绑定企业账号并登录')}</strong>
      <p className="mt-1 text-xs leading-5 text-muted">{t('检测到与你本地账号同邮箱的企业身份。验证该账号的本地密码后即可完成绑定并直接登录。')}</p>
    </div>
    {error && <FloatingError>{error}</FloatingError>}
    <div className="flex flex-col gap-1.5">
      <label htmlFor="bind-email" className="text-sm font-medium text-ink">{t('邮箱')}</label>
      <Input id="bind-email" type="email" required autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" />
    </div>
    <div className="flex flex-col gap-1.5">
      <label htmlFor="bind-password" className="text-sm font-medium text-ink">{t('密码')}</label>
      <Input id="bind-password" type="password" required autoComplete="current-password" maxLength={128} value={password} onChange={event => setPassword(event.target.value)} placeholder={t('请输入密码')} />
    </div>
    <Button type="submit" pending={pending} className="h-11 w-full">{t('绑定并登录')}</Button>
    <p className="text-2xs leading-4 text-muted">{t('绑定邀请 5 分钟内有效。成功后该账号的其他会话将被退出。')}</p>
  </form>;
}

/** Enterprise single sign-on entry, including the OIDC result notice carried by the route search. */
function EnterpriseLoginBlock({ web, suppressError = false }: { web: WebClient; suppressError?: boolean }) {
  useLocale();
  const search = useRouteSearch<{ oidc: string }>();
  const result = search.oidc === 'failed' ? t('企业身份验证未完成或已过期，请重新发起。你仍可使用本地账号登录。')
    : search.oidc === 'link_required' ? t('请先使用本地账号登录，再到「账号资料」绑定企业账号；新用户请联系管理员。')
    : search.oidc === 'forbidden' ? t('此账号没有管理工作台访问权限，请从用户入口登录。') : '';
  const query = useQuery({ queryKey: ['oidc-public'], queryFn: () => web.oidcInfo() });
  const start = useMutation({ mutationFn: () => web.oidcStart(), onSuccess: data => window.location.assign(data.authorization_url) });
  return <div className="mt-4 flex flex-col gap-2">
    {result && <FloatingError>{result}</FloatingError>}
    {query.isPending && !suppressError && <p role="status" className="text-sm text-muted">{t('正在读取企业登录方式…')}</p>}
    {query.error && !suppressError && <FloatingError action={<Button type="button" variant="secondary" size="sm" pending={query.isFetching} onClick={() => void query.refetch()}>{t('重试')}</Button>}>{t(query.error.message)}</FloatingError>}
    {query.data?.enabled && <>
      <div className="my-1 flex items-center gap-3 text-2xs text-muted" role="separator">
        <span className="h-px flex-1 bg-line" /><span>{t('企业工作空间')}</span><span className="h-px flex-1 bg-line" />
      </div>
      <Button type="button" variant="secondary" className="w-full" pending={start.isPending} onClick={() => start.mutate()}>
        {!start.isPending && <Building2 size={16} aria-hidden="true" />}{t('使用{{provider}}登录', { provider: query.data.provider_name })}
      </Button>
      <p className="text-xs text-muted">{t('将跳转到企业身份服务完成验证。')}</p>
    </>}
  </div>;
}

/** Token flows from the verification and reset mails; the token arrives as a route search parameter. */
function TokenFlow({ kind, web, siteName, homeHref, onDone }: { kind: 'verify' | 'reset'; web: WebClient; siteName: string; homeHref?: string; onDone: () => void }) {
  useLocale();
  const { token = '' } = useRouteSearch<{ token: string }>();
  const [done, setDone] = useState(false);
  const policy = useQuery({ queryKey: ['auth-policy'], queryFn: () => web.authPolicy() });
  const form = useAppForm({ defaultValues: { password: '', confirm_password: '' }, onSubmit: async values => {
    form.clearErrors();
    const fields = kind === 'reset' ? passwordErrors(values.password, values.confirm_password) : {};
    if (Object.keys(fields).length) { form.applyServerError(new AppError('INVALID_INPUT', AUTH_MESSAGES.invalid, '', fields)); return; }
    await submit.mutateAsync().catch(() => {});
  } });
  const submit = useMutation({
    mutationFn: () => kind === 'verify' ? web.verifyEmail(token) : web.resetPassword({ token, password: form.getValues('password') }),
    onSuccess: () => { form.reset(); setDone(true); },
    onError: (error: Error) => form.applyServerError(error),
  });
  const title = done ? kind === 'reset' ? t('密码已重置') : t('邮箱验证成功') : kind === 'verify' ? t('验证邮箱') : t('设置新密码');
  const description = done ? kind === 'verify' ? t('邮箱验证成功，现在可以登录。') : t('密码已更新，旧会话已退出。')
    : kind === 'reset' ? t('修改后，所有设备上的旧会话都会退出。') : t('确认后启用账号，再使用密码登录。');
  return <AuthLayout siteName={siteName} homeHref={homeHref} scene={done ? 'done' : kind === 'reset' ? 'recover' : 'mail'} caption={kind === 'reset' ? t('账户恢复') : t('验证邮箱')}>
    <AuthHeading title={title} description={description} complete={done} />
    {done ? <div className="flex flex-col items-center gap-6">
      <Link to="/login" className={cn(buttonVariants(), 'h-11 w-full')} onClick={onDone}>{t('返回登录')}</Link>
    </div> : <AppForm form={form} requiredMode="optional" className="flex flex-col gap-4 [&_[data-app-field]_input]:h-11 [&_button[aria-pressed]]:h-11">
      {!token && <Alert variant="danger">{t('链接缺少凭据，请从最新邮件重新打开。')}</Alert>}
      {policy.error && <FloatingError action={<Button type="button" variant="secondary" size="sm" pending={policy.isFetching} onClick={() => void policy.refetch()}>{t('重试')}</Button>}>{t(policy.error.message)}</FloatingError>}
      {kind === 'reset' && <>
        <AppField name="password" label={t('新密码')}><Input type="password" required autoComplete="new-password" maxLength={128} placeholder={t('至少 12 个字符')} /></AppField>
        <AppField name="confirm_password" label={t('确认新密码')}><Input type="password" required autoComplete="new-password" maxLength={128} placeholder={t('再次输入新密码')} /></AppField>
      </>}
      <Button type="submit" className="h-11 w-full" pending={submit.isPending} disabled={policy.isPending || !token}>{kind === 'verify' ? t('确认验证邮箱') : t('保存新密码')}</Button>
      <p className="text-center text-sm"><AuthLink to="/login" disabled={submit.isPending} onNavigate={onDone}>{t('返回登录')}</AuthLink></p>
    </AppForm>}
  </AuthLayout>;
}

function MFAFlow({web,siteName,homeHref,onDone}:{web:WebClient;siteName:string;homeHref?:string;onDone:()=>void}) {
 useLocale();
 const [recovery,setRecovery]=useState(false);
 const form=useAppForm({schema:'SecurityCodeInput',defaultValues:{code:''},onSubmit:values=>{verify.mutate(values.code);}});
 const verify=useMutation({mutationFn:(code:string)=>web.verifyMFA(code),onSuccess:()=>{form.reset();onDone();},onError:form.applyServerError});
 const cancel=useMutation({mutationFn:()=>web.cancelMFA(),onSuccess:onDone});
 return <AuthLayout siteName={siteName} homeHref={homeHref} scene="secure" caption={t('双重验证')}>
   <AuthHeading title={t('双重验证')} description={t('登录凭据已验证，请在 5 分钟内完成双重验证。')} />
   <AppForm form={form} className="[&_[data-app-field]_input]:h-11">
     {recovery
       ? <AppField name="code" label={t('恢复码')}><Input required minLength={20} maxLength={20} autoComplete="off" placeholder={t('请输入恢复码')} /></AppField>
       : <AppOTPField name="code" label={t('身份验证器验证码')} />}
     <Button type="submit" className="h-11" pending={verify.isPending}>{t('验证并登录')}</Button>
     <div className="flex flex-wrap items-center justify-between gap-2">
       <Button type="button" variant="link" disabled={verify.isPending || cancel.isPending}
         onClick={() => { setRecovery(value => !value); form.reset(); }}>{recovery ? t('使用身份验证器') : t('使用恢复码')}</Button>
       <Button type="button" variant="ghost" pending={cancel.isPending} disabled={verify.isPending} onClick={() => cancel.mutate()}>{t('返回登录')}</Button>
     </div>
   </AppForm>
 </AuthLayout>;
}
