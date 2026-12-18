<!-- Author: yunnuo <ymz@ebox.vip> -->
# 表单交互规范

适用于 Platform、Standalone Web 与 Desktop 的共享界面。组件按字段语义选择；组件库支持某类交互，不代表产品已经增加短信、住宿、地区资料或文件上传服务。CLI 不引入 UI。新建/编辑实体默认使用共享 `FormDrawer`，让内容滚动而标题与提交操作稳定可见。

## 控件与行为

输入、文本域、搜索和选择器使用一致的细边框。聚焦时原边框直接变为主题焦点色，紧贴同色的半透明外环；下拉展开时保留焦点样式。外环为 2px、15% 同色，错误态边框与外环同步使用危险色，标签不变红。只读使用弱底色，不响应悬停，保留键盘焦点与复制能力；禁用时标签和控件同步变淡。悬停不覆盖焦点和校验状态。标签输入、富文本等组合控件在外框呈现编辑焦点，内部编辑区不重复描边。列表首行与固定顶栏之间须留出完整外环的空间。

默认输入值与占位提示采用 14px，上置标签 13px，帮助与校验文字 12px，随设备字号偏好缩放。表单分组标题与字段标签应有层级区别。字段说明通过 `AppField` / `AppControllerField` 的 `hint` 传入，与控件建立可访问关联。列表和导航搜索共用字段圆角和 16px 图标。`AppForm` 默认统一上置标签；纯文本表单可整体指定 `labelLayout="floating"`，不得混排两种高度。`Textarea` 设置 `maxLength` 时默认显示右对齐计数，`Input` 用 `showCount` 启用；90% 起警示，计数关联到控件并礼貌播报。

| 场景 | 统一规则与入口 |
| --- | --- |
| 文本、邮箱、数值、多行输入 | 实体抽屉内 `Input` / `Textarea` 使用固定上置标签，36px 高的普通输入、细边框和 surface 底色；不以大面积灰底区分控件。`FormDrawer` 统一提供标签布局，业务页不逐个覆盖。Web 安装向导通过 `ControlLabelProvider layout="stacked"` 统一输入框与下拉框的标签位置和高度。独立认证流程可保留浮动标签。label 始终存在，placeholder 只用于示例，不能作为唯一标签。`AppField` 自动传入 label、id 与校验关联；表格内编辑仍保留可访问标签。 |
| 邮箱、短信与身份验证器的六位一次性代码 | `AppOTPField` / `InputOTP` 显示六个方格，输入前进、Backspace 后退、选区替换与整段粘贴共用原生文本编辑。一个原生输入保留一个 Tab 停靠点，支持 `autocomplete="one-time-code"` 的浏览器/系统验证码建议。不能据此宣称已经提供短信发送或所有设备都会自动填充。 |
| 图形验证码与恢复码 | 图形验证码使用普通 `Input`，旁边放可点击刷新的验证码图片；两者在窄屏保持同一行，帮助与错误放在输入框下方。输入框传 `autoComplete="off"`，长度和字符限制按实际挑战设置，不套用六格 OTP。恢复码同样使用普通文本框。 |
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
| 密码 | 眼睛图标表示当前状态：密文为带斜线的眼睛，明文为睁眼；按钮标题与可访问名称说明下一步动作。切换时保留值与输入焦点。新密码分段强度条在输入框内侧显示，通过段数、语义色和可访问文字表达弱/中/强，输入和清空不改变高度。强度仅作本地填写建议，不能替代服务端密码规则。已存储密钥、安装凭据等秘密不按用户密码估分，传 `strength={false}`。 |
| 单值选项 | 表单的常规单值选项用下拉；需要直接比较的少量互斥选项由页面显式使用 RadioGroup，大量或需要检索的项用 Combobox。`SimpleSelect` 默认使用下拉，超过 20 项自动使用 Combobox，宿主可用 `presentation="combobox"` 明确声明搜索语义。紧凑工具栏可显式保留下拉，不把菜单/操作按钮当作表单选项机械替换。布尔值仍用 Switch 或 Checkbox。 |
| 校验与帮助 | 默认失焦校验，提交检查所有适用字段；修改时不逐键新增错误，服务端返回错误立即映射并聚焦。未修改字段的服务端错误不能被失焦清除，避免下方链接在点击过程中跳动；修改该字段后清除旧服务端错误，下次失焦继续本地校验。错误紧贴对应控件下方，说明修改方式；`FieldFeedback` 从首帧保留一个行高，错误临时取代可见帮助，修正后恢复帮助，不保留旧错误节点。长消息可点击或键盘展开，完整文本仍关联到控件。首次报错和修正均不能移动后续字段或提交按钮。帮助文字是显式设计决策，只用于 placeholder 与标签表达不了的规则（单位、保留值、关联影响），不按长度或格式约束机械生成。登录、注册、找回密码等认证表单不放常驻帮助：输入要求写进框内 placeholder，仅在输入不合法时报错。两者同时通过 `aria-describedby` 关联。 |
| 必填与选填 | 所有必填字段统一在 label 后加 danger 色星号，星号不参与可访问名称；选填项不标记，不按必填比例切换。仅特殊表单显式使用 `requiredMode="optional"` 时标注选填项，字段按契约、rules/native required 或显式 required 判断，不能把可选业务字段误标必填。 |

## 接线方式

实体新增/编辑使用 `FormDrawer` + `AppForm layout="panel"`。非字段错误自动滚动并聚焦到正文末尾的 `FormSummary`。关闭按钮、Esc 和 `FormDrawerCancel` 统一触发未保存修改确认，提交时禁止关闭，成功后直接结束。非 RHF 编辑器向 `FormDrawer` 提供 `dirty`。抽屉固定标题区，`AppFormBody` 独立滚动、列间隔 16px，`AppFormFooter` 固定操作；业务页不自拼 `overflow-y-auto`、sticky footer 或抽屉尺寸。将字段直接放在 `AppFormBody`，分组用 `AppFormSection`。短字段按容器宽度自动成对排列，落单字段、长文本和开关独占一行，375px 单列。短表单无需分组标题和分隔线。字段较多时可用 `size="lg"`。确认、查看详情和少量字段的短临时任务继续使用 `Modal`；危险操作使用 `ConfirmDialog`。认证、安装和设置保留各自页面/流程。

系统设置是不进抽屉的页面级配置：页面自带唯一 `PageHeader`（路由图标、标题与说明），正文使用 `FormPageShell`（宽屏 96rem 居中画布）+ `FormSection`（卡片分组）+ `FormGrid` + `FormActionsBar` 并统一 stacked 标签；不再在卡片内重复同名标题或显示“持久化”类内部徽标。分组标题使用浅主色底与强调色图标，卡片以较强边框和轻阴影与画布分层；输入框静止边框需能从画布辨认。分组字段仍包在带 aria-label 的 `fieldset` 中，便于无障碍分组与既有验收；分组表单在 2xl 使用三列、长文本跨列，低于 2xl 保持两列并在移动端回到单列。主保存动作只有一个——基础设置/账户安全/邮件设置放在页面底部操作栏并保持视口内可见，存储/通知/模板继续使用各自卡片或工具栏底部的唯一保存按钮，品牌图片等自带保存动作的子面板不重复。分组选项卡保持单行滚动，不换行或增加第二级 Tab；账户安全与邮件设置是独立路由，不增加页面级选项卡。

```tsx
{open && <FormDrawer title={t('新增用户')} onClose={close} pending={save.isPending}>
  <AppForm form={form} layout="panel">
    <AppFormBody>
      <AppField name="username" label={t('账号')}><Input required /></AppField>
      <AppField name="email" label={t('邮箱')}><Input type="email" required /></AppField>
    </AppFormBody>
    <AppFormFooter>
      <FormDrawerCancel disabled={save.isPending} />
      <Button type="submit" pending={save.isPending}>{t('保存')}</Button>
    </AppFormFooter>
  </AppForm>
</FormDrawer>}
```

按阅读顺序相邻放置姓名和工号等相关字段。独立 `AppForm` 默认限宽 48rem；它与 `AppFormBody`、`AppFormSection` 及未指定列数的 `FormGrid` 均依据容器空间排版，每列至少 14.5rem 才配对。长地址、复杂选择器等用 `className="col-span-full"` 显式占整行。不嵌套额外的列布局，避免破坏自动配对和键盘顺序。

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

非原生控件使用 `AppControllerField`，把 id/name/ref/onBlur/aria 属性接到真实控件；邮箱、短信和身份验证器的六位一次性代码使用 `AppOTPField`，图形验证码使用 `AppField` + `Input` 配图片。自定义搜索选择器仍组合共享 `Combobox`，不复制第二套结果面板。文本框宽度由字段含义和父布局决定：端口等短数值限宽，实体编辑和设置分组保留适当最大宽度，移动端不溢出。页面不通过祖先选择器覆盖共享输入框的底色和边框；静止状态也必须能从周围背景辨认输入区域。

## 验证

共享层测试粘贴、删除、IME、失焦、禁用、受控更新、异步搜索旧结果、区间边界与闰日。真实业务页面验证初始焦点、选择与清除后的依赖字段、提交/取消、权限拒绝，以及中英文、明暗和 375px。搜索浮层打开前后，后续字段的位置应保持不变；文件进度必须来自确认字节。截图/trace 放 build/ 或测试产物，不能进源码文档。
