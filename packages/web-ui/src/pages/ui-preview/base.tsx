// Author: yunnuo <ymz@ebox.vip>
// Description: Interactive synthetic base-family examples, with real controlled state.
import { useRef, useState, type ReactNode } from 'react';
import themeTokens from '../../../../theme/src/resolved.gen.json';
import { Plus, Settings2, Sparkles } from 'lucide-react';
import { fieldErrorText, FormDrawerCancel, Alert, Avatar, Badge, Breadcrumb, BreadcrumbItem, BreadcrumbSeparator, Button, Checkbox, ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Drawer, DrawerContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, FormDrawer, Input, Kbd, Label, Modal, NativeSelect, Popover, PopoverContent, PopoverTrigger, Progress, RadioGroup, RadioGroupItem, Separator, SimpleSelect, Skeleton, Switch, Table, TableBody, TableCell, TableEmpty, TableHead, TableHeader, TableRow, Tabs, Textarea, Tooltip, useMessage } from '@unicore/ui';
import { AppField, AppForm, AppFormBody, AppFormFooter, useAppForm } from '@unicore/form';
import { Accordion, Announcement, ButtonGroup, Carousel, CloseButton, ColorPicker, Combobox, CommandPalette, ContextMenu, Counter, FileUploadDropzone, IconButton, InputOTP, Cascader, RangeSlider, TagInput, LinkButton, Meter, Notification, NotificationViewport, NumberField, Pagination, SearchField, SegmentedControl, Slider, SocialButton, Spinner, TagGroup, TimeField, TreeView, type NotificationPosition } from '@unicore/ui/controls';
import { BirthDatePicker, DateCalendar, DatePicker, MeetingScheduler, type DateRange } from '@unicore/ui/calendar';
import { MultiSelect } from '@unicore/ui/controls';
import { defineMessages, t, useLocale } from '../../i18n';
import { baseIds, type BaseId } from './catalog';
import { Sample, Feedback } from './frame';

type PreviewNotification = { id: string; variant: 'information' | 'success' | 'error' | 'avatar' | 'actions' | 'icon' };

const buttonLabels = defineMessages({
  primary: '保存', secondary: '取消', ghost: '更多', danger: '删除', dangerSoft: '移除', link: '查看详情',
  sm: '小号', md: '中号', lg: '大号',
});
const badgeLabels = defineMessages({ subtle: '草稿', primary: '进行中', success: '已完成', danger: '失败', warning: '待处理', info: '提示' });
const dialogLabels = defineMessages({ dialog: '对话框', modal: '模态框', confirm: '确认操作' });

export function BaseDemo({ id }: { id: BaseId }) {
  const locale = useLocale(); const message = useMessage();
  const [text, setText] = useState(''); const [number, setNumber] = useState<number | ''>(42); const [flag, setFlag] = useState(false); const [open, setOpen] = useState(false); const [selection, setSelection] = useState('one'); const [ids, setIds] = useState<string[]>([]); const [expanded, setExpanded] = useState<string[]>([]); const [date, setDate] = useState('2026-11-13'); const [range, setRange] = useState<DateRange | null>(null); const [calendarRange, setCalendarRange] = useState<Partial<DateRange>>({}); const [zone, setZone] = useState('UTC'); const [cycle, setCycle] = useState<'h12' | 'h23'>('h23'); const [modalType, setModalType] = useState('dialog'); const [price, setPrice] = useState<readonly [number, number]>([20, 80]);
  const [notifications, setNotifications] = useState<PreviewNotification[]>([]); const [notificationPosition, setNotificationPosition] = useState<NotificationPosition>('top-right'); const notificationSequence = useRef(0);
  const options = [{ value: 'one', label: t('选项一') }, { value: 'two', label: t('选项二') }, { value: 'three', label: t('选项三'), disabled: true }];
  const notificationPositions: Array<{ value: NotificationPosition; label: string }> = [
    { value: 'top-left', label: t('左上') }, { value: 'top-center', label: t('顶部中心') }, { value: 'top-right', label: t('右上') },
    { value: 'bottom-left', label: t('左下') }, { value: 'bottom-center', label: t('底部中心') }, { value: 'bottom-right', label: t('右下') },
  ];
  const addNotification = (variant: PreviewNotification['variant']) => setNotifications(current => [...current.slice(-4), { id: String(++notificationSequence.current), variant }]);
  const closeNotification = (id: string) => setNotifications(current => current.filter(item => item.id !== id));
  const renderNotification = (item: PreviewNotification) => {
    const deadline = { autoDismissDuration: 8000, onDismiss: () => closeNotification(item.id) };
    switch (item.variant) {
      case 'information': return <Notification key={item.id} {...deadline} status="information" title={t('新版本可用')} description={t('刷新以开始使用最新更新。')} />;
      case 'success': return <Notification key={item.id} {...deadline} status="success" title={t('更改已保存')} description={t('工作空间设置已更新。')} />;
      case 'error': return <Notification key={item.id} {...deadline} status="error" title={t('上传失败')} description={t('请检查文件大小并重试。')} />;
      case 'avatar': return <Notification key={item.id} {...deadline} status="information" avatar={{ alt: t('示例用户'), initials: 'LS', presence: 'busy' }} title={t('示例用户')} timestamp={t('刚刚')} description={t('在启动清单中提到了你。')} />;
      case 'actions': return <Notification key={item.id} {...deadline} status="information" title={t('备份已就绪')} description={t('最新的工作空间备份已可下载。')} actions={[
        { id: 'later', label: t('稍后'), variant: 'secondary', onClick: () => closeNotification(item.id) },
        { id: 'download', label: t('下载'), variant: 'primary', onClick: () => { closeNotification(item.id); message.success(t('本地操作示例')); } },
      ]} />;
      case 'icon': return <Notification key={item.id} {...deadline} status="success" icon={Sparkles} title={t('自定义图标')} description={t('使用任意图标组件。')} />;
    }
  };
  const action = (value: string) => { setText(value); setNumber(value.length); };
  const feedback = text && ['button', 'command-palette', 'context-menu', 'dropdown', 'file-upload'].includes(id) ? <Feedback>{text}</Feedback> : null;
  let demo: ReactNode;
  switch (id) {
    case 'accordion': demo = <Accordion items={options.map(option => ({ id: option.value, title: option.label, content: <p>{t('对话框正文文案，用于检查排版与按钮顺序。')}</p>, disabled: option.disabled }))} value={ids} onValueChange={setIds} />; break;
    case 'announcement': demo = flag ? <Button onClick={() => setFlag(false)}>{t('重置')}</Button> : <Announcement tone="info" onDismiss={() => setFlag(true)} dismissLabel={t('关闭')}>{t('合成示例：仅修改本页内存状态，不连接服务。')}</Announcement>; break;
    case 'avatar': demo = <div className="flex gap-3"><Avatar initials="UC" /><Avatar initials="UN" /></div>; break;
    case 'breadcrumb': demo = <Breadcrumb><BreadcrumbItem><a href="#catalog-top">{t('组件预览')}</a></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem current>{t('面包屑')}</BreadcrumbItem></Breadcrumb>; break;
    case 'button': demo = <div className="flex flex-wrap gap-2">{(['primary','secondary','ghost','danger','dangerSoft','link'] as const).map(variant => <Button key={variant} variant={variant} onClick={() => action(t(buttonLabels[variant]))}>{t(buttonLabels[variant])}</Button>)}{(['sm','md','lg'] as const).map(size => <Button key={size} size={size} onClick={() => action(t(buttonLabels[size]))}>{t(buttonLabels[size])}</Button>)}<Button pending>{t('等待中')}</Button><Button disabled>{t('已禁用')}</Button></div>; break;
    case 'button-group': demo = <ButtonGroup label={t('操作')}>{options.map(option => <Button key={option.value} variant={selection === option.value ? 'primary' : 'secondary'} disabled={option.disabled} onClick={() => setSelection(option.value)}>{option.label}</Button>)}</ButtonGroup>; break;
    case 'carousel': demo = <Carousel label={t('组件预览')} slides={options.map(option => ({ id: option.value, content: <div className="rounded-lg bg-surface-alt p-8">{option.label}</div>, label: option.label }))} value={typeof number === 'number' ? number % 3 : 0} onValueChange={setNumber} />; break;
    case 'checkbox': demo = <Checkbox checked={flag} onChange={setFlag}>{t('选项一')}</Checkbox>; break;
    case 'chip': demo = <div className="flex flex-wrap gap-2">{(['subtle','primary','success','danger','warning','info'] as const).map(variant => <Badge key={variant} variant={variant}>{t(badgeLabels[variant])}</Badge>)}</div>; break;
    case 'close-button': demo = <CloseButton label={t('关闭')} onClick={() => setFlag(!flag)} />; break;
    case 'color-picker': demo = <ColorPicker label={t('颜色')} value={text || themeTokens.light['brand-accent']} onValueChange={setText} />; break;
    case 'combobox': demo = <Combobox label={t('选项')} options={options} value={selection} onValueChange={setSelection} />; break;
    case 'command-palette': demo = <><Button onClick={() => setOpen(true)}>{t('打开菜单')} <Kbd>⌘ K</Kbd></Button><CommandPalette title={t('操作')} searchLabel={t('搜索')} emptyLabel={t('暂无数据')} open={open} onOpenChange={setOpen} items={options.map(option => ({ id: option.value, label: option.label, disabled: option.disabled, onSelect: () => action(option.label) }))} /></>; break;
    case 'context-menu': demo = <ContextMenu label={t('操作')} actions={options.map(option => ({ id: option.value, label: option.label, disabled: option.disabled, onSelect: () => action(option.label) }))}><div className="rounded-lg border border-dashed border-line p-6">{t('右键或 Shift+F10 打开菜单')}</div></ContextMenu>; break;
    case 'counter': demo = <><Counter value={Number(number)} max={99} label={t('数量')} /><Button onClick={() => setNumber(Number(number) + 1)}>{t('增加')}</Button></>; break;
    case 'date-calendar': demo = <><DateCalendar locale={locale} value={date} onChange={setDate} min="2026-11-01" max="2026-12-31" /><DateCalendar locale={locale} mode="range" value={calendarRange} onChange={setCalendarRange} defaultMonth="2026-11-01" /><Feedback>{date} / {calendarRange.start} – {calendarRange.end}</Feedback></>; break;
    case 'date-picker': demo = <><BirthDatePicker label={t('出生日期')} value={date} onChange={setDate} /><DatePicker label={t('日期')} locale={locale} value={date} onChange={setDate} /><DatePicker label={t('日期范围')} locale={locale} mode="range" value={range} onChange={setRange} /><MeetingScheduler locale={locale} date={date} onDateChange={setDate} timeZone={zone} timeZones={['UTC','Asia/Shanghai']} onTimeZoneChange={setZone} hourCycle={cycle} onHourCycleChange={setCycle} selectedSlotId={text} onSlotSelect={slot => setText(slot.id)} slots={[{ id: 'slot-1', start: '2026-11-13T09:00:00Z', end: '2026-11-13T09:30:00Z' }, { id: 'slot-2', start: '2026-11-13T10:00:00Z', end: '2026-11-13T10:30:00Z', disabled: true }]} /><Feedback>{date} / {range?.start} – {range?.end} / {zone}</Feedback></>; break;
    case 'divider': demo = <><p>{t('概览')}</p><Separator /><p>{t('明细')}</p></>; break;
    case 'drawer': demo = <><Button onClick={() => setOpen(true)}>{t('打开抽屉')}</Button><Drawer open={open} onOpenChange={setOpen}><DrawerContent title={t('面板标题')}><Input label={t('名称')} value={text} onChange={event => setText(event.target.value)} /></DrawerContent></Drawer><FormDrawerSample /></>; break;
    case 'dropdown': demo = <DropdownMenu><DropdownMenuTrigger asChild><Button variant="secondary">{t('打开菜单')}</Button></DropdownMenuTrigger><DropdownMenuContent><DropdownMenuLabel>{t('操作')}</DropdownMenuLabel><DropdownMenuItem onSelect={() => action(t('新建笔记'))}><Plus size={14} />{t('新建笔记')}</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => action(t('删除'))}>{t('删除')}</DropdownMenuItem><DropdownMenuItem disabled>{t('已禁用')}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>; break;
    case 'file-upload': demo = <FileUploadDropzone label={t('选择文件')} description={t('仅列出文件名，不上传文件。')} accept=".txt,.csv" multiple maxFiles={3} maxSize={1024 * 1024} onFiles={files => setText(files.map(file => file.name).join(', '))} onReject={files => setText(files.map(file => `${file.file.name}: ${file.reason}`).join(', '))} />; break;
    case 'icon-button': demo = <IconButton label={t('设置')} onClick={() => setFlag(!flag)}><Settings2 size={16} /></IconButton>; break;
    case 'input': demo = <><Label htmlFor="preview-input">{t('账号')}</Label><Input id="preview-input" value={text} onChange={event => setText(event.target.value)} placeholder={t('占位文本')} />
      <Input label={t('邮箱')} defaultValue="not-an-email" aria-invalid aria-describedby="preview-email-error" /><p id="preview-email-error" role="alert" className={fieldErrorText}>{t('出错提示文案')}</p>
      <Input aria-label={t('只读')} value={t('只读')} readOnly /><Input aria-label={t('已禁用')} value={t('已禁用')} disabled />
      <Textarea aria-label={t('备注')} defaultValue={t('备注')} maxLength={50} /></>; break;
    case 'input-otp': demo = <InputOTP label={t('验证码')} value={text} onValueChange={setText} onComplete={value => message.info(value)} />; break;
    case 'link-button': demo = <LinkButton href="#catalog-top">{t('返回顶部')}</LinkButton>; break;
    case 'meter': demo = <Meter label={t('进度')} value={Number(number)} />; break;
    case 'modal': demo = <><div className="flex flex-wrap gap-2">{(['dialog','modal','confirm'] as const).map(kind => <Button key={kind} variant="secondary" onClick={() => { setModalType(kind); setOpen(true); }}>{t(dialogLabels[kind])}</Button>)}</div><Dialog open={open && modalType === 'dialog'} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{t('对话框标题')}</DialogTitle><DialogDescription>{t('对话框正文文案，用于检查排版与按钮顺序。')}</DialogDescription></DialogHeader><Input aria-label={t('名称')} value={text} onChange={event => setText(event.target.value)} /><DialogFooter><Button variant="secondary" onClick={() => setOpen(false)}>{t('取消')}</Button><Button onClick={() => { setFlag(true); setOpen(false); }}>{t('保存')}</Button></DialogFooter></DialogContent></Dialog>{open && modalType === 'modal' && <Modal className="flex flex-col gap-4" title={t('模态框标题')} onClose={() => setOpen(false)}><Input aria-label={t('名称')} value={text} onChange={event => setText(event.target.value)} /><Button onClick={() => { setFlag(true); setOpen(false); }}>{t('保存')}</Button></Modal>}{open && modalType === 'confirm' && <ConfirmDialog title={t('确认删除这条记录？')} description={t('仅删除本页的合成输入。')} confirmLabel={t('确认删除')} cancelLabel={t('取消')} danger pending={false} onConfirm={() => { setText(''); setFlag(true); setOpen(false); }} onCancel={() => setOpen(false)} />}</>; break;
    case 'notification': demo = flag ? <Button onClick={() => setFlag(false)}>{t('重置')}</Button> : <Notification status="success" title={t('更改已保存')} description={t('工作空间设置已更新。')} timestamp={t('刚刚')} onDismiss={() => setFlag(true)} dismissLabel={t('关闭')} actions={[{ id: 'view', label: t('查看'), variant: 'secondary', onClick: () => setFlag(true) }]} />; break;
    case 'notification-viewport': demo = <><div className="flex flex-wrap items-end gap-2"><SimpleSelect label={t('通知位置')} value={notificationPosition} onChange={value => setNotificationPosition(value as NotificationPosition)} options={notificationPositions} /><Button variant="secondary" onClick={() => addNotification('information')}>{t('信息通知')}</Button><Button variant="secondary" onClick={() => addNotification('success')}>{t('成功通知')}</Button><Button variant="secondary" onClick={() => addNotification('error')}>{t('错误通知')}</Button><Button variant="secondary" onClick={() => addNotification('avatar')}>{t('带头像的通知')}</Button><Button variant="secondary" onClick={() => addNotification('actions')}>{t('带操作的通知')}</Button><Button variant="secondary" onClick={() => addNotification('icon')}>{t('自定义图标通知')}</Button></div><NotificationViewport position={notificationPosition}>{notifications.map(renderNotification)}</NotificationViewport></>; break;
    case 'number-field': demo = <NumberField label={t('数量')} value={number} onValueChange={setNumber} min={0} max={100} />; break;
    case 'pagination': demo = <Pagination current={Math.max(1, Number(number) % 8)} total={8} onPageChange={setNumber} />; break;
    case 'popover': demo = <Popover><PopoverTrigger asChild><Button>{t('打开气泡')}</Button></PopoverTrigger><PopoverContent><Label htmlFor="preview-popover">{t('名称')}</Label><Input id="preview-popover" value={text} onChange={event => setText(event.target.value)} /></PopoverContent></Popover>; break;
    case 'progress': demo = <><Progress value={Number(number)} aria-label={t('进度')} /><Slider label={t('进度')} value={Number(number)} onValueChange={setNumber} min={0} max={100} /></>; break;
    case 'radio': demo = <>{[false, true].map(invalid => <div key={String(invalid)} className="space-y-3">
      <div className="flex items-center gap-4"><Checkbox checked={flag} onChange={setFlag} aria-invalid={invalid}>{t('选项')}</Checkbox><Switch aria-label={t('状态')} checked={flag} onChange={setFlag} aria-invalid={invalid} /></div>
      <RadioGroup label={t('单选组')} value={selection} onValueChange={setSelection} aria-invalid={invalid}>{options.map(option => <RadioGroupItem key={option.value} value={option.value} itemLabel={option.label} disabled={option.disabled}>{option.label}</RadioGroupItem>)}</RadioGroup>
      {invalid && <p className={fieldErrorText}>{t('出错提示文案')}</p>}
    </div>)}</>; break;
    case 'search-field': demo = <><SearchField label={t('搜索')} value={text} onValueChange={setText} /><Feedback>{options.filter(option => option.label.includes(text)).map(option => option.label).join(', ') || t('暂无数据')}</Feedback></>; break;
    case 'segmented-control': demo = <SegmentedControl label={t('选项')} options={options} value={selection} onValueChange={setSelection} />; break;
    case 'select': demo = <><SimpleSelect label={t('状态')} options={options} value={selection} onChange={setSelection} /><NativeSelect aria-label={t('状态')} value={selection} onChange={event => setSelection(event.target.value)}>{options.map(option => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}</NativeSelect>
      <SimpleSelect label={t('选项')} options={Array.from({ length: 24 }, (_, i) => ({ value: String(i + 1), label: `${t('选项')} ${i + 1}` }))} value={text || '1'} onChange={setText} />
      <MultiSelect label={t('标签')} value={ids} onValueChange={setIds} options={options} />
      <fieldset className="space-y-2"><legend className="text-base font-medium">{t('只读')}</legend>
        <SimpleSelect label={t('状态')} options={options} value={selection} onChange={setSelection} readOnly />
        <MultiSelect label={t('标签')} value={options.map(option => option.value)} options={options} onValueChange={setIds} readOnly />
        <DatePicker label={t('日期')} value={date} onChange={setDate} readOnly />
        <Combobox label={t('选项')} options={options} value={selection} onValueChange={setSelection} readOnly />
      </fieldset></>; break;
    case 'skeleton': demo = <div aria-label={t('等待中')} className="space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/3" /></div>; break;
    case 'slider': demo = <RangeSlider label={t('范围筛选')} value={price} onValueChange={setPrice} min={0} max={100} />; break;
    case 'social-button': demo = <SocialButton icon={<Plus size={16} />} onClick={() => setFlag(!flag)}>{t('本地选择示例')}</SocialButton>; break;
    case 'spinner': demo = <Spinner label={t('等待中')} />; break;
    case 'switch': demo = <><Switch checked={flag} onChange={setFlag} aria-label={t('已启用')} /><Switch checked disabled onChange={() => {}} aria-label={t('已禁用')} /></>; break;
    case 'table': demo = <Table><TableHeader><TableRow><TableHead>{t('账号')}</TableHead><TableHead>{t('状态')}</TableHead><TableHead>{t('操作')}</TableHead></TableRow></TableHeader><TableBody><TableRow><TableCell>sample-01</TableCell><TableCell><Badge variant="success">{t('已启用')}</Badge></TableCell><TableCell><Button variant="link" onClick={() => setFlag(!flag)}>{t('编辑')}</Button></TableCell></TableRow><TableEmpty colSpan={3}>{t('暂无数据')}</TableEmpty></TableBody></Table>; break;
    case 'tabs': demo = <><Tabs id="preview-tabs" label={t('选项卡')} value={selection} onChange={setSelection} items={options.map(option => ({ id: option.value, label: option.label }))} /><p>{options.find(option => option.value === selection)?.label}</p></>; break;
    case 'tag-group': demo = <><TagInput label={t('标签')} value={ids} onValueChange={setIds} maxTags={5} /><TagGroup label={t('选项')} items={options.filter(option => !expanded.includes(option.value)).map(option => ({ id: option.value, label: option.label, removable: true, disabled: option.disabled }))} selectionMode="multiple" value={ids} onValueChange={setIds} onRemove={id => setExpanded([...expanded, id])} /></>; break;
    case 'textarea': demo = <><Label htmlFor="preview-textarea">{t('明细')}</Label><Textarea id="preview-textarea" value={text} onChange={event => setText(event.target.value)} /></>; break;
    case 'time-field': demo = <TimeField label={t('时间')} value={text} onValueChange={setText} />; break;
    case 'toast': demo = <div className="flex flex-wrap gap-2"><Button onClick={() => message.success(t('操作成功'))}>{t('触发成功消息')}</Button><Button variant="dangerSoft" onClick={() => message.error(t('操作失败'))}>{t('触发错误消息')}</Button><Button variant="secondary" onClick={() => message.info(t('本地选择示例'))}>info</Button><Button variant="secondary" onClick={() => message.warning(t('本地选择示例'))}>warning</Button><Button variant="secondary" onClick={() => message.primary(t('等待中'))}>loading</Button></div>; break;
    case 'tooltip': demo = <Tooltip label={t('提示文案')}><Button variant="secondary" onClick={() => setFlag(!flag)}>{t('悬停查看提示')}</Button></Tooltip>; break;
    case 'tree-view': demo = <><Cascader label={t('级联选择')} value={ids} onValueChange={setIds} options={[{value:'a',label:t('选项一'),children:[{value:'b',label:t('选项二'),children:[{value:'c',label:t('选项三')}]}]}]} /><TreeView label={t('选项')} nodes={[{ id: 'root', label: t('工作空间'), children: options.map(option => ({ id: option.value, label: option.label, disabled: option.disabled })) }]} selectedIds={ids} onSelectionChange={setIds} expandedIds={expanded} onExpandedChange={setExpanded} /></>; break;
  }
  return <Sample id={id}>{demo}{feedback}</Sample>;
}

function FormDrawerSample() {
  useLocale();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');
  const form = useAppForm({ defaultValues: { title: '', body: '' }, onSubmit: values => { setSaved(values.title); setOpen(false); } });
  return <><Button variant="secondary" onClick={() => { form.reset(); setOpen(true); }}>{t('新建笔记')}</Button>
    {open && <FormDrawer title={t('新建笔记')} description={t('合成示例：仅修改本页内存状态，不连接服务。')} onClose={() => setOpen(false)}>
      <AppForm form={form} layout="panel">
        <AppFormBody>
          <AppField name="title" label={t('标题')}><Input required maxLength={120} /></AppField>
          <AppField name="body" label={t('正文')}><Textarea rows={8} maxLength={5000} /></AppField>
        </AppFormBody>
        <AppFormFooter><FormDrawerCancel /><Button type="submit">{t('保存笔记')}</Button></AppFormFooter>
      </AppForm>
    </FormDrawer>}
    {saved && <Feedback>{saved}</Feedback>}
  </>;
}
export default function BaseSection() { useLocale(); return <div className="grid min-w-0 gap-x-8 gap-y-10 lg:grid-cols-2">{baseIds.map(id => <BaseDemo key={id} id={id} />)}<section className="space-y-2"><Alert variant="danger" title={t('保存失败')}>{t('网络超时，请重试。')}</Alert><Alert variant="warning">{t('此操作不可撤销。')}</Alert><Alert variant="info">{t('本地选择示例')}</Alert><Alert variant="success">{t('操作成功')}</Alert></section></div>; }
