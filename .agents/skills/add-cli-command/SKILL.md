---
name: add-cli-command
description: 增加独立 Cobra CLI 命令、参数、管道输入、文件处理、出站请求或机器可读输出。
metadata:
  author: yunnuo <ymz@ebox.vip>
---

# add-cli-command

先核对 cmd/cli、internal/adapter/cli/command.go、internal/bootstrap/core.go。Web 包内的管理和备份命令属于实例运维，不能添加到独立 CLI。

- 明确未传参数、显式空值、stdin、文件优先级、输入上限、退出码与取消语义。命令只做解析和输出，规则和用例进入共享 Core。
- 若约定按原始字节限长，先用 `io.LimitReader(reader, limit+1)` 有界读取，检查读取错误和字节数，再处理编码、换行与空白。只读 limit 字节会把超长输入误当成合法输入。可参照现有 execute 命令。
- 不启动服务，不装配平台身份、Wails、SQL 驱动或持久化。需要出站 HTTP 时在适配器和组合根注入，领域和用例不依赖 net/http。
- stdout 只输出约定结果，诊断走 stderr，不泄露令牌或原始敏感内容。更新 help 和应用说明。

验证 go test ./internal/adapter/cli、pnpm check:boundaries 和 make build-cli。先用真实管道验证正常输入得到预期结果，排除命令未注册也会非零退出的问题。再测空输入、恰好达到上限、超出一个字节、错误参数和取消。分别断言 stdout、stderr 与退出码，确认不初始化实例。
