<!-- Author: yunnuo <ymz@ebox.vip> -->
# 快速开始

Unicore 是应用开发框架，可用于构建 Web、桌面与 CLI 产品。本业务应用模板不包含个人笔记参考业务；业务模块从 `internal/modules/<slug>` 接入，框架提供安装、平台身份、设置、文件存储、通知、运行监控与更新等能力。

## 选择产品形态

| 形态 | 载体 / profile | 账号与管理 | 数据库 |
| --- | --- | --- | --- |
| Platform | Web / `web-platform` | 统一账号、多角色、用户与管理工作台 | SQLite、PostgreSQL、MySQL |
| Standalone | Web / `web-standalone` | 单用户，无平台账号或管理后台 | SQLite、PostgreSQL、MySQL |
| Standalone | 原生桌面 / `desktop` | 与单机 Web 相同的本地业务 | 自动初始化 SQLite |
| CLI | 命令行 / `cli` | 无界面，直接调用共享 Core | 无自身持久化 |

Web 的形态在安装向导中确定，安装后不能切换。Standalone Web 面向本机回环访问，远程访问请选用 Platform。详细支持范围见 [支持与兼容性](https://unicore.ebox.vip/support)。

## 准备环境

安装 Go 1.26.12+、Node.js 22.22.2+、pnpm 11.25.0、Git、Make 和 ripgrep（`rg`）。Node.js 的其他支持版本见根目录 `package.json` 的 `engines`。Windows 开发 Web/CLI 可使用 WSL2；原生桌面开发需在目标系统安装 [Wails 依赖](https://wails.io/docs/gettingstarted/installation)。

```sh
make install
make docs
```

## 第一次启动

在仓库根目录同时启动前后端：

```sh
make dev
```

打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。按 Ctrl+C 停止两个进程。端口被占用时可执行 `make dev DEV_API_PORT=3001 DEV_WEB_PORT=5174`，以命令打印的地址为准。需要分别调试时仍可运行 `make dev-server` 和 `make dev-web`。

1. 首次打开会进入 `/install`。读取 `data/bootstrap.token`，将一次性安装凭据填入向导。
2. 选择 Platform 或 Standalone，再选择 SQLite 或已准备的数据库。Platform 需要创建管理员账号；Standalone 直接进入本地工作区。
3. 完成安装后打开工作台。平台检查账号安全、文件存储、通知和管理端运行监控；单机在本机访问时检查概览的主机资源与程序状态。
4. 按 [应用开发](development.md) 把自己的业务模块接入 `internal/modules/<slug>`。

安装会在 `data/` 保存数据库、配置、文件及密钥。保留完整目录，正常重启无需再次安装。一次性安装凭据用于保护向导，与数据库密码和数据加密密钥不同。

::: warning 数据库初始化
试用请使用新建的专用数据库。非空库只有在勾选清空并精确确认库名后才会初始化；其他 Unicore 实例的数据受归属保护。清空会删除目标库的数据，安装前务必核对目标。
:::

## 进入工作台

用户入口为 `/login`，管理入口默认为 `/admin`（可在安装时修改）。二者共用账号、密码和会话，管理权限由角色授权决定。Standalone 不提供登录或平台管理工作台。

账号安全、公告、文件与通知见 [使用手册](workspace.md)。

## 运行命令行样板

CLI 的文本分析调用共享 Core，无需启动 Web 或安装数据库：

```sh
make dev-cli ARGS='execute --text "Hello Unicore"'
```

## 接下来

- [创建自己的应用](development.md)：设置产品名称、代码仓库与桌面标识。
- [功能开关](features.md)：配置可选的授权与更新集成。
- [部署到服务器](deployment.md)：配置数据库、持久化目录和 HTTPS。
- [从源码构建](build.md)：生成 Web、桌面和 CLI 发行包。

启动失败时先查看终端日志，并检查端口、目录权限和数据库连接。常见问题见 [FAQ](faq.md)。
