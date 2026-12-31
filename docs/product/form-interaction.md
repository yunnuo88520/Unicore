<!-- Author: yunnuo <ymz@ebox.vip> -->
# 表单交互规范

适用于 Platform、Standalone Web 与 Desktop 的共享界面。组件按字段语义选择；组件库支持某类交互，不代表产品已经增加短信、住宿、地区资料或文件上传服务。CLI 不引入 UI。新建/编辑实体默认使用共享 `FormDrawer`，让内容滚动而标题与提交操作稳定可见。

## 控件与行为

| 场景 | 统一规则与入口 |
| --- | --- |
| 文本、邮箱、数值、多行输入 | 全站默认顶置静态标签（stacked），普通单行控件统一 36px（`h-9`），多行输入保留适当高度；使用细边框与 surface 底色。`Input` / `Textarea` 无需额外 Provider，`AppField` / `AppControllerField` 默认 `floating={false}`，与 `SimpleSelect` / `Combobox` 的标签位置一致。同一表单不混用浮动与顶置标签；仅明确设计的兼容场景通过 `ControlLabelProvider layout="floating"` 或字段 `floating` 显式开启浮动。登录/安装等独立大号流程统一 44px（`h-11`）输入、下拉和操作按钮。label 始终存在，placeholder 只用于示例，不能作为唯一标签。`AppField` 自动传入 id 与校验关联；表格内编辑仍保留可访问标签。 |
| 邮箱、短信与身份验证器的六位一次性代码 | `AppOTPField` / `InputOTP` 显示六个方格，输入前进、Backspace 后退、选区替换与整段粘贴共用原生文本编辑。一个原生输入保留一个 Tab 停靠点，支持 `autocomplete="one-time-code"` 的浏览器/系统验证码建议。不能据此宣称已经提供短信发送或所有设备都会自动填充。 |
| 图形验证码与恢复码 | 图形验证码使用普通 `Input`，旁边放可点击刷新的验证码图片；两者在窄屏保持同一行，字段说明放在控件行上方，错误在输入框下固定槽显示。输入框传 `autoComplete="off"`，长度和字符限制按实际挑战设置，不套用六格 OTP。恢复码同样使用普通文本框。 |
| 文件上传 | `FileUploadDialog` / `FileUploadDropzone` 使用虚线拖放区，提供点击选择与键盘入口，区内在选择前写明类型和单文件大小限制。每个文件显示名称、真实进度、状态及移除入口；暂停、放弃和删除沿用真实 SDK 生命周期。纯选择组件等待上传时进度为 0，不能用计时器制造上传进度；受控 `files` 的移除由宿主 `onRemove` 执行。 |
| 连续起止日期 | `DatePicker mode="range"`，起止之间连续高亮；完整区间检查两端及中间禁用日。手输/快捷区间同步可见月份，Apply 才提交，取消丢弃草稿。住宿等连续日期不拆成互不关联的两个选择器。 |
| 出生日期 | `BirthDatePicker` 使用年、月、日三列可滚动列表，保留键盘操作，切换年月时校正闰日与大小月，禁止越过宿主给定的 min/max；不自动新增用户出生日期存储。 |
| 价格等范围筛选 | `RangeSlider` 使用双端滑块，并提供同步数值输入；两端不能交叉。年龄、身高、端口、限额等精确值优先 `Input type="number"` / `NumberField`。单端 Slider 用于连续调节；需要精度时必须配同步输入。 |
| 大量候选项 | `Combobox` 输入过滤、匹配文字高亮，方向键移动、Enter 选取、Esc 关闭、清除回焦。结果通过 Portal 锚定在输入框下，限制高度并内部滚动，不能以内嵌卡片或列表挤动后续字段。服务端搜索由宿主 debounce/query 驱动；空关键词不请求和不列出全部用户，加载期间隐藏旧结果，选中值与搜索草稿分开。用户名等业务内容传 `translateOptions={false}`。 |
| 省市区等层级 | `Cascader` 选中一级后在相邻列展开下一级，切换父级清除旧后代；窄屏允许弹层内横向滚动，不能撑宽整页。末级选择才提交完整路径。 |
| Platform 管理端部门单选 | `pages/admin/department-select.tsx` 的 `DepartmentSelect` 组合 `Popover`、`Input` 和 `TreeView`，接收已有部门目录和选中 ID。默认按成员归属隐藏停用分支；`mode="filter"` 可筛选停用部门，`mode="parent"` 配合 `excludeBranch` 排除自身子树。用 `emptyLabel` 区分未分配、全部部门和作为根部门；搜索与折叠不改变已选 ID。 |
| 角色、岗位等既有目录多选 | `MultiSelect` 使用锚定浮层、搜索与多选列表，保持选中标签，方向键移动、Enter 切换选项、Escape 回到触发器；Enter 没有活动候选时不提交父表单。加载/错误/重试不清空原选择，业务禁用项由宿主提供；不支持随意创建目录值。 |
| 兴趣、技能等多值 | `TagInput` 按 Enter 提交标签，IME 确认不提交，标签提供独立删除按钮；空输入 Backspace 聚焦最后一个标签的删除按钮，重复/数量限制给出就地提示。后台字段仍由业务契约决定。 |
| 公开账号表单 | 登录、注册、找回密码使用固定上置标签和单列输入，输入框统一 44px 高，提交按钮与验证码刷新按钮同高。图形验证码与输入框同排，校验错误显示在输入框下方。找回密码第一步只填邮箱，收到验证码请求的响应后显示验证码和新密码输入；更换邮箱时清空验证码与密码。 |
| 密码 | 真实密码输入默认提供眼睛按钮，切换后保留值与焦点；设置新密码时显示弱/中/强的分段强度条，由 danger/warning/success 令牌表达，文字同时说明状态。启用强度提示时从首次渲染起预留固定高度，空值只隐藏内容；输入、清空或切换可见性均不移动下方字段或按钮。强度仅作本地填写建议，不能替代服务端密码规则。已存储密钥、安装凭据等秘密不按用户密码估分，传 `strength={false}`。 |
| 单值选项 | 表单的常规单值选项用下拉；需要直接比较的少量互斥选项由页面显式使用 RadioGroup，大量或需要检索的项用 Combobox。`SimpleSelect` 默认使用下拉，超过 20 项自动使用 Combobox，宿主可用 `presentation="combobox"` 明确声明搜索语义。紧凑工具栏可显式保留下拉，不把菜单/操作按钮当作表单选项机械替换。布尔值仍用 Switch 或 Checkbox。 |
| 校验与帮助 | 采用「晚惩罚、早奖励」：`mode: 'onBlur'`、`reValidateMode: 'onChange'`，首次失焦或提交才新增错误，报错后修改正确立即清除，无需再次失焦；首次提交前的失焦错误也由字段包装器在修改时复验。提交检查所有适用字段，服务端返回错误立即映射并聚焦。未修改字段的服务端错误不能被失焦清除，避免下方链接在点击过程中跳动；修改该字段后清除旧服务端错误，继续按本地校验时机处理。字段固定采用方案 B：`Label → Hint → Control → Error`；常驻帮助紧贴 label 下方、控件上方，错误只在控件正下方说明修改方式。首次渲染即预留固定一行，首次失焦、提交、服务端报错和纠正后，字段、下方控件与按钮的位置和尺寸均不变。长文可悬停或聚焦展开，完整说明通过 aria-describedby 关联。自定义字段始终挂载 FieldFeedback，只切换 message。多指操作按指针分别记录，最后一个指针抬起或取消才解除等待。窗口失焦、页面隐藏或离开时清空按下状态，避免后续表单的键盘校验延迟。帮助文字是显式设计决策，只用于 placeholder 与标签表达不了的规则（单位、保留值、关联影响），不按长度或格式约束机械生成。登录、注册、找回密码等认证表单不放常驻帮助：输入要求写进框内 placeholder，仅在输入不合法时报错。有帮助时关联 `${id}-hint`，有错误时同时关联 `${id}-error`，并保留宿主提供的 `aria-describedby`；错误槽无错误时也始终挂载。必填选择项通过 `requiredMessage` 提供“请选择…”文案，不能暴露字符串长度等底层校验。异步候选读取失败使用带重试的浮层，无候选提示使用常驻 `ValidationLine role="status"` 等固定信息槽，不条件插入字段间的段落。 |
| 必填与选填 | 全站默认 `requiredMode="required"`，必填字段在 label 后加 danger 色红色 `*`，星号必须 `aria-hidden="true"`，不参与可访问名称；不按必填比例自动翻转。只有登录、改密等明确设计的全必填独立流程可在 `AppForm` 显式传 `requiredMode="optional"`，此模式隐藏必填星号并只标“选填”；中后台业务表单和混合必填/选填的安装向导使用默认模式。字段按契约、rules/native required 或显式 required 判断，并向真实控件传递 required/aria-required，不能把可选业务字段误标必填。 |

## 接线方式

同一次失败只走一个反馈入口。能定位的字段错误只在字段旁显示，首错可聚焦。没有对应控件的保存失败、操作被拒和版本冲突使用浮层，禁止在表单、页头、按钮旁插入错误块。普通失败用共享消息或 AppForm 自带的浮层，两者共用队列和去重。Modal、FormDrawer 与 ConfirmDialog 自动将消息放在模态可访问范围，页面不另建浮层位置。需要重试或重新读取时使用带 action 的 FloatingError，保留草稿，确认后再丢弃。首次加载没有可展示内容时，在原内容区域给出失败和重试。已有数据时保留内容，刷新失败只浮层提示。

这条规则同时覆盖字段校验与非字段失败。图形验证码错误通过明确的 `CAPTCHA_INVALID` 错误码关联到已挂载的验证码字段，使用其固定反馈槽；账号或密码不正确、限流、权限拒绝、网络或服务不可用等无法归属单一字段的失败由 `FormSummary` / `FloatingError` 提示，不在表单顶部追加 Alert，也不重复显示字段错误。附件、部门目录或身份服务读取失败同样使用带重试的浮层；保留已加载内容、字段与草稿，不能因为失败移除已有选择区。首次加载失败的整块内容替代态、操作完成后的批量结果与操作前风险说明按各自语义呈现，不作为表单提交错误插入字段之间。

同一规则延伸到表单周围的页面内容：列表、概览、账号资料、阅读记录与详情不能在后台刷新失败时撤掉已展示内容。多文件上传中每行的进度与错误共用固定高度槽；更新确认等已知的并发状态提示预留高度，不在用户准备点击操作时插入新段落。

实体新增/编辑使用 `FormDrawer` + `AppForm layout="panel"`。抽屉固定标题区，`AppFormBody` 独立滚动、字段间隔 16px，`AppFormFooter` 固定操作；业务页不自拼 `overflow-y-auto`、sticky footer 或抽屉尺寸。字段默认单列，不为短表单额外套分组标题和分隔线。仅语义相关、都较短且没有长帮助文字的字段可在宽屏成对排列，采用 `grid-cols-1 items-start sm:grid-cols-2`，375px 必须回到单列；不得把一侧提示留成另一字段下的大块空白。字段较多时可用 `size="lg"`。确认、查看详情和少量字段的短临时任务继续使用 `Modal`；危险操作使用 `ConfirmDialog`。认证、安装和设置保留各自页面/流程。

危险操作确认只说明操作对象和后果。已知资源仍被引用等不可执行条件时，先禁用动作并提供可聚焦的原因，不让用户重复确认后才得知已知限制。前端判断不能替代服务端校验，列表读取后发生并发变化时仍须拒绝。失败提示说明本次拒绝原因，确认文案不再重复同一限制。验收同时检查可见文案的含义，不能只统计 alert 或消息组件的数量。

系统设置是不进抽屉的页面级配置：页面自带唯一 `PageHeader`（路由图标、标题与说明），正文使用 `FormPageShell`（宽屏 96rem 居中画布）+ `FormSection`（卡片分组）+ `FormGrid` + `FormActionsBar` 并统一 stacked 标签；不再在卡片内重复同名标题或显示“持久化”类内部徽标。分组标题使用浅主色底与强调色图标，卡片以较强边框和轻阴影与画布分层；输入框静止边框需能从画布辨认。分组字段仍包在带 aria-label 的 `fieldset` 中，便于无障碍分组与既有验收；分组表单在 2xl 使用三列、长文本跨列，低于 2xl 保持两列并在移动端回到单列。主保存动作只有一个——基础设置/账户安全/邮件设置放在页面底部操作栏并保持视口内可见，存储/通知/模板继续使用各自卡片或工具栏底部的唯一保存按钮，品牌图片等自带保存动作的子面板不重复。分组选项卡保持单行滚动，不换行或增加第二级 Tab；账户安全与邮件设置是独立路由，不增加页面级选项卡。

```tsx
{open && <FormDrawer title={t('新增用户')} onClose={close} pending={save.isPending}>
  <AppForm form={form} layout="panel">
    <AppFormBody>
      <AppField name="username" label={t('账号')}><Input required /></AppField>
      <AppField name="email" label={t('邮箱')}><Input type="email" required /></AppField>
    </AppFormBody>
    <AppFormFooter>
      <Button type="button" variant="secondary" onClick={close}>{t('取消')}</Button>
      <Button type="submit" pending={save.isPending}>{t('保存')}</Button>
    </AppFormFooter>
  </AppForm>
</FormDrawer>}
```

可选双列只包裹语义相关的短字段，例如姓名与工号；长文本、帮助说明和复杂控件保持单列。不要给整个抽屉正文套两列栅格，也不要在 footer 旁重复状态提示。

```tsx
const form = useAppForm({ schema: 'UserCreate', defaultValues, onSubmit });
<AppForm form={form}>
  <AppField name="username" label={t('账号')} hint={t('用作登录，创建后不可修改。')}>
    <Input required minLength={3} maxLength={64} autoComplete="username" />
  </AppField>
  <AppField name="password" label={t('初始密码')}>
    <Input type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
  </AppField>
</AppForm>
```

非原生控件使用 `AppControllerField`，把 id/name/ref/onBlur/aria 属性接到真实控件。无候选等字段状态传入已翻译的 `status`，以中性 `role="status"` 与错误复用同一固定反馈槽；错误优先显示，纠正后恢复状态信息，并通过 `aria-describedby` 关联，不能额外占一行。邮箱、短信和身份验证器的六位一次性代码使用 `AppOTPField`，图形验证码使用 `AppField` + `Input` 配图片。自定义搜索选择器仍组合共享 `Combobox`，不复制第二套结果面板。文本框宽度由字段含义和父布局决定：端口等短数值限宽，实体编辑和设置分组保留适当最大宽度，移动端不溢出。所有表单容器与可编辑控件默认使用不透明 surface，浅色主题为纯白，深色主题为对应 surface；边界由可见细边框承担。页面不得通过祖先 CSS、背景工具类或透明度覆盖控件默认填充与边框。选中、悬停、禁用和校验状态沿用各自语义。真实浏览器验收同时断言实际表面色与边框，设计检查拒绝页面 CSS 对输入控件背景的覆盖。

## 验证

共享层测试默认顶置标签、红色必填星号、`Label → Hint → Control → Error` DOM 顺序、帮助/报错关联与失焦/提交后修改即清错，并覆盖粘贴、删除、IME、禁用、受控更新、异步搜索旧结果、区间边界与闰日。固定槽的结构与高度约束由单测覆盖；字段容器实际高度与下方控件、按钮位置需在真实浏览器中测量，不能以 jsdom 的零矩形证明无位移。真实业务页面验证初始焦点、选择与清除后的依赖字段、提交/取消、权限拒绝，以及中英文、明暗和 375px。搜索浮层打开前后，后续字段的位置应保持不变；文件进度必须来自确认字节。截图/trace 放 build/ 或测试产物，不能进源码文档。
