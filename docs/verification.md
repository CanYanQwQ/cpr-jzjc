# v1.0.4 GitHub 验证

本版本包含指纹／糖果自动方法选择、指纹与糖果正常／恢复次数、手动糖果和鹈鹕独立诊断、三类结果展开及记录色块布局。SDK、宿主合同与打包器继续固定 CPR 3.71.0。

2027-01-01，[GitHub Actions 运行 53176585056](https://github.com/CanYanQwQ/cpr-jzjc/actions/runs/53176585056) 全部通过，构建源码为 [`bc4488cf7d8778107c008a0c67d59dca7dec108f`](https://github.com/CanYanQwQ/cpr-jzjc/commit/bc4488cf7d8778107c008a0c67d59dca7dec108f)。运行窗口为 17:55:28–18:11:29 UTC；x86_64 任务耗时 15 分 55 秒，ARM64 任务耗时 13 分 15 秒。

| 验证项 | Linux x86_64 | Linux ARM64 |
| --- | --- | --- |
| Rust 单元测试 | 55 通过，11.05 秒 | 55 通过，19.67 秒 |
| CPR 3.71.0 宿主兼容性测试 | 1 通过 | 1 通过 |
| 最终安装包 RPC 回归 | 231 通过，592.417 秒 | 231 通过，600.146 秒 |
| Rust 格式、Clippy、前端类型与生产构建、API 回归 | 通过 | 通过 |
| 包摘要、资源、ELF 架构及进程内评分 | 通过 | 通过 |
| 1.0.3 正式包到 1.0.4 的共享状态升级 | 通过 | 通过 |
| 原有界面、自动循环及三类结果 Chromium 回归 | 全部通过，无页面错误 | 不重复执行浏览器 |

RPC 回归覆盖 Luna 判定、多次有效结果聚合、手动指纹归组与重计时、糖果／鹈鹕诊断无账户动作和时钟副作用、自动糖果隔离与恢复、音频配置与未完成任务迁移，以及既有队列和持久化边界。两种架构均使用实际 1.0.3 安装包与本轮 1.0.4 包共享模拟宿主状态，确认原设置、指纹历史和独立账号时钟保留，未重放已提交的模型请求；新 2／3 次默认值仅用于新任务。

浏览器回归覆盖 1440、390 和 320 像素宽度下的三类按钮、紧凑展开区、结果切换及账号／历史表横向滚动边界。1440 像素账号表从滚动位置 0 到 124 后，展开预览仍完整可见。按 CPR 3.71.0 宿主 CSP 条件运行的鹈鹕预览检查通过：宿主与预览均为独立 opaque origin，预览无宿主子桥、无外部请求和 CSP 错误，CSS 动画在同一 `timeOrigin` 下持续推进。原有界面及新循环界面的 `pageErrors` 均为空。

本轮模拟截图包括[桌面结果展开区](screenshots/v1.0.4-method-results-1440.png)、[手机结果展开区](screenshots/v1.0.4-method-results-390.png)、[320 像素窄屏](screenshots/v1.0.4-method-results-320.png)、[宿主条件下的鹈鹕预览](screenshots/v1.0.4-official-host-pelican-preview.png)及[手机循环设置](screenshots/v1.0.4-cycle-settings-mobile.png)。

| 目标架构 | 包大小（字节） | 安装包 SHA-256 |
| --- | --- | --- |
| x86_64-unknown-linux-gnu | 15099880 | `27dc3820ebb651b95f420ca532938c752cbc6b0bdad4bd9451e89a66a0152bf2` |
| aarch64-unknown-linux-gnu | 14902258 | `22d196de1362496cc40e299092c3d7ff27431cf132a21382061aa170766d8a40` |

发布直接使用该运行的两份已测试安装包及 `.sha256`，不在本地重新打包。后续仅补充 Markdown 和模拟截图，构建来源仍为上述提交。

本地仅编辑、下载和静态审阅文件，不安装项目依赖，不编译、格式化或运行测试。自动验证使用模拟宿主和模型响应，不对真实上游模型质量作保证；不额外发起真实账号的付费测试。

2027-01-01，生产宿主沿用既有 GitHub 来源，通过 CPR 官方 `verify`、`install`、`version-plan` 和 `switch-version` 接口，将原插件实例从 1.0.3 切换至上述 SHA-256 的 x86_64 版 1.0.4。实际实例 revision 为 208，保持 enabled／running，`loadError` 和运行失败信息均为空。

配置 revision 3 保留，原配置字段递归核对一致，原有 19 条检测历史及独立账号时钟完整保留。新增指纹／糖果次数均为正常 2 次、恢复 3 次，自动方法仍为 `fingerprint`；原模型、推理以及正常 30 分钟／降智 2880 分钟设置不变。`app.js` 和 CSS 均返回 HTTP 200、正确 MIME 及 `x-cpr-plugin-response: 1`。此次仅核验管理状态与静态资源，没有额外发起付费模型检测，不代表真实上游模型实测通过。

---

# v1.0.3 GitHub 验证

本版本新增手动及一键检测跳过自动等待、完成后重算账号周期，并保留在途互斥、失败结论、归组动作重试和自动定时规则。SDK 与打包器继续固定到 CPR 3.71.0 正式版提交。

2027-01-01，[GitHub Actions 运行 53152085222](https://github.com/CanYanQwQ/cpr-jzjc/actions/runs/53152085222) 全部通过，构建源码为 [`d082ed764d70174f16ff78706c03f8b400d84580`](https://github.com/CanYanQwQ/cpr-jzjc/commit/d082ed764d70174f16ff78706c03f8b400d84580)。运行窗口为 14:30:21–14:44:19 UTC。

| 验证项 | Linux x86_64 | Linux ARM64 |
| --- | --- | --- |
| Rust 单元测试 | 47 通过 | 47 通过 |
| CPR 3.71.0 宿主兼容性测试 | 1 通过 | 1 通过 |
| 最终安装包 RPC 回归 | 212 通过，486.975 秒 | 212 通过，498.672 秒 |
| Rust 格式、Clippy、前端类型与生产构建、API 回归 | 通过 | 通过 |
| 包摘要、资源、ELF 架构及进程内评分 | 通过，84 个模型 | 通过，84 个模型 |
| 原有界面与自动循环 Chromium 回归 | 均通过，无页面错误 | 不重复执行浏览器 |

新增 RPC 场景覆盖首次等待前手动、尚未维护／新发现账号的手动提交、正常与降智状态提前检测、恢复、失败与取消后的周期、在途与归组互斥、跨重启请求重放，以及结算确认丢失后的稳定时钟。旧自动到期与分组回归保留。

浏览器覆盖单号、所选和跨页一键检测，确认窗口中的 `gpt-6.3-astra`、`xhigh`、Key 用量与重计时说明，1001 个账号按 500 分批、失败批沿用请求 ID 续交及提交后再启动调度。原有桌面队列出现时列表位置稳定、320／390 像素布局和 iframe 确认窗口可见性检查均保留并通过。新的[账户页](screenshots/cycle-accounts.png)和[确认窗口](screenshots/cycle-manual-confirmation.png)截图来自本次运行。

| 目标架构 | 包大小（字节） | 安装包 SHA-256 |
| --- | --- | --- |
| x86_64-unknown-linux-gnu | 15074614 | `751e3cae721dd9c709344ba0afb6510971bf20e4a58ef0b84650e10c3242be94` |
| aarch64-unknown-linux-gnu | 14879398 | `d764a3647f155d65a717e9035f86ebf84395bee062b8ce0ff3d993500d43aae3` |

发布直接使用该运行的两份已测试安装包及 `.sha256`；之后仅更新 Markdown 和截图，未修改代码或构建输入。本地只编辑、下载与静态审阅文件，没有安装项目依赖、编译、运行项目测试或启动浏览器回归。

上述回归使用模拟宿主和模型响应，不代表对真实上游模型质量或真实账号手动检测结果的验证。

---

# v1.0.2 GitHub 验证

本版本适用于 CPR **3.71.0 正式版**，SDK 与官方打包器固定到同一提交 [`8f13e01dc723aa819475e921c8bc2655e00089af`](https://github.com/zyycn/codex-proxy-rs/tree/8f13e01dc723aa819475e921c8bc2655e00089af)。新增独立 `cycle` 状态命名空间，原有状态 schema 和配额保持不变。

2027-01-01，[GitHub Actions 运行 53137408432](https://github.com/CanYanQwQ/cpr-jzjc/actions/runs/53137408432) 全部通过，构建源码为 [`436f87941c4215602092ea1f4f080267f195d010`](https://github.com/CanYanQwQ/cpr-jzjc/commit/436f87941c4215602092ea1f4f080267f195d010)。运行时间为 12:18:46–12:33:22 UTC。

| 验证项 | Linux x86_64 | Linux ARM64 |
| --- | --- | --- |
| Rust 单元测试 | 44 通过 | 44 通过 |
| CPR 3.71.0 宿主清单兼容性测试 | 1 通过 | 1 通过 |
| 最终安装包 RPC 回归 | 202 通过 | 202 通过 |
| Rust 格式检查、Clippy | 通过 | 通过 |
| 前端类型检查、生产构建、API 分页与循环接口回归 | 通过 | 通过 |
| 安装包摘要、资源、ELF 架构及进程内评分 | 通过，84 个内置模型 | 通过，84 个内置模型 |
| Chromium 原有界面与自动循环回归 | 全部通过，无页面错误 | 不重复运行浏览器 |

RPC 回归覆盖首次启用、新增与迟发现账号、独立时钟、手动多组与兜底、检测中不移组、隔离与恢复、失败和归组重试、重启与历史清理、账号删除，以及各入口的冷却限制。x86_64 耗时 501.444 秒，ARM64 耗时 494.115 秒。

浏览器回归在 GitHub x86_64 容器内执行，使用本次包内二进制生成模拟数据。自动循环覆盖自定义分钟／小时／天、保存不探测不移组、正常目标与 CPR 当前分组的区别、冷却期禁用提前手动检测，以及 1440 和 390 像素宽度下的时间输入可读性与布局。[桌面设置截图](screenshots/cycle-settings.png)、[手机设置截图](screenshots/cycle-settings-mobile.png)和[账户页面截图](screenshots/cycle-accounts.png)均来自这次运行。

两份安装包均在原生 GitHub runner 的 Debian 12 容器内构建，并使用目标版本的官方 CLI 打包：

| 目标架构 | 包大小（字节） | 安装包 SHA-256 |
| --- | --- | --- |
| x86_64-unknown-linux-gnu | 15067107 | `1bc72a11416c7d2cd45b6c4a9125839de8eddaa41943fb4044102dd0d0d22b01` |
| aarch64-unknown-linux-gnu | 14873965 | `3dbe0def422c74e7f6210cba72e841503269bb7812efa485304fcad4a0593008` |

发布直接使用该运行已测试的安装包和 `.sha256`；之后仅补充 Markdown 与截图，未修改代码或构建输入。本地仅编辑、下载和人工审阅文件，没有安装项目依赖、编译、启动浏览器或运行项目测试。

未连接真实 CPR 实例或生产账号，也未在真实宿主执行安装和版本切换。以下保留历史验证证据。

---

# v1.0.1 GitHub 验证（已撤下历史版本）

该版本已撤下，不再提供下载。以下保留当时真实执行的验证证据，不代表当前 v1.0.2 的验证结果。

目标宿主为 CPR 3.71.0 正式版。SDK 与官方 CLI 固定到标签对应的提交 [`8f13e01dc723aa819475e921c8bc2655e00089af`](https://github.com/zyycn/codex-proxy-rs/tree/8f13e01dc723aa819475e921c8bc2655e00089af)。

按该提交的官方[清单文档](https://github.com/zyycn/codex-proxy-rs/blob/8f13e01dc723aa819475e921c8bc2655e00089af/backend/crates/gateway-plugin/sdk/docs/manifest.md)、[宿主合同](https://github.com/zyycn/codex-proxy-rs/blob/8f13e01dc723aa819475e921c8bc2655e00089af/backend/crates/gateway-plugin/runtime/plugin-host-compatibility.json)和[CLI 文档](https://github.com/zyycn/codex-proxy-rs/blob/8f13e01dc723aa819475e921c8bc2655e00089af/backend/apps/plugin-cli/README.md)核对：

- 清单 v2、RPC v9；management v2、maintenance v1、observer v2、middleware v7（attempt）、scheduler v4。
- 宿主范围精确为 `=3.71.0`，兼容性测试包含目标版本、构建元数据及不支持版本的边界。
- SDK 与打包器使用相同固定提交，保留现有资源、目标架构及私有状态声明。
- 对照官方[管理 API](https://github.com/zyycn/codex-proxy-rs/blob/8f13e01dc723aa819475e921c8bc2655e00089af/docs/api.md)及对应类型，核对账户分页、详情与配额、分组选项、批量更新和错误日志的路由与 JSON 字段，未发现现有调用需要调整。

2027-01-01，[GitHub Actions 第 1 次运行](https://github.com/CanYanQwQ/cpr-jzjc/actions/runs/53117012221)整体成功，构建源码为 [`f75a17a27f3a91761dde365009fa99d9fb033edb`](https://github.com/CanYanQwQ/cpr-jzjc/commit/f75a17a27f3a91761dde365009fa99d9fb033edb)：

| 验证项 | Linux x86_64 | Linux ARM64 |
| --- | --- | --- |
| Rust 单元测试 | 43 通过 | 43 通过 |
| 宿主清单兼容性测试 | 1 通过 | 1 通过 |
| 最终包 RPC 回归 | 186 通过 | 186 通过 |
| Rust 格式检查、Clippy | 通过 | 通过 |
| 前端类型检查、生产构建、API 回归 | 通过 | 通过 |
| 包摘要、资源、ELF 架构及进程内评分 | 通过，84 个内置模型 | 通过，84 个内置模型 |

两份安装包均由 GitHub 原生 runner 在 Debian 12 容器中构建，并使用相同目标提交的官方 CLI 打包：

| 目标架构 | 包大小（字节） | 安装包 SHA-256 |
| --- | --- | --- |
| x86_64-unknown-linux-gnu | 14992196 | `c341fca6596ca88d8cc0b7b4c2667822cbbd267f551136467375efb68bce5327` |
| aarch64-unknown-linux-gnu | 14802391 | `824ec4544f0855cf9cb4e67eca29acd9d57b6ef744edeb6d42af93f306fff107` |

本次发布直接使用该运行已测试的安装包及其 `.sha256`，后续提交仅补充 Markdown 验证记录，未修改代码和构建输入。本地未安装项目依赖、执行测试或构建。

未在真实 CPR 实例安装或使用真实账户验证。下方为上游历史记录，不代表本分支 v1.0.1 的测试结果。

---

# v3.8.0 本地验证

本次核对了 CPR [3.70.1 RC1](https://github.com/zyycn/codex-proxy-rs/commit/08c84d05c1aa424c8d2649482c2e0d66c70cc8ad) 和 [RC2](https://github.com/zyycn/codex-proxy-rs/commit/033213444a6cec04f6e0046dc710c39e4f5a55f1) 的 SDK 变更，两版协议均为 RPC v9。SDK 和打包工具沿用 CPR 3.70.0 正式版。清单使用单个 SemVer 范围，数字 RC 序号小于上界中的字母标识符。范围也能匹配部分更早的 3.70.1 预发布标识，仅对 RC 系列声明支持，排除 3.70.1 正式版。

- Rust 43 项单元测试、1 项宿主兼容测试、格式检查和 Clippy 通过。评分一致性测试对照与内置检测器相同提交的 14 组上游结果。
- Linux x86_64 通过 186 项模拟宿主 RPC 测试。覆盖完整账户快照、排班、过载退避、批次恢复、存储满额、删除中断和进度增量更新。
- 从本地构建的 v3.7.2 安装包升级至 v3.8.0，配置、计划、历史和指纹库保留，未重复执行模型请求。
- 两个安装包均通过摘要、资源和 ELF 架构校验。x86_64 包通过进程内评分，ARM64 在 QEMU 下通过六项模拟宿主测试，包含指纹评分与被动筛选。
- 前端类型检查、构建、API 测试和 Chromium 界面回归通过。另以中文字体检查 1440、1100、390、320 像素宽的队列工具栏。

本地构建关闭了跨模块链接时优化。验证使用模拟宿主和模型响应，未连接真实账户或部署到生产 CPR。后续 RC 发布时仍需核对协议和接口变化。

# v3.7.2 本地验证

SDK 与官方打包器固定到 [CPR 3.70.0 正式版](https://github.com/zyycn/codex-proxy-rs/commit/e110812fe1b6726459ce709ec11e7cb4f59c9643)。对比 RC4 和正式版，插件 SDK、运行时和 CLI 源码一致。清单兼容性测试接受 RC4 与正式版，排除 RC3 及更早版本和 3.70.1。

- 41 项 Rust 单元测试、1 项清单兼容性测试、格式检查、Clippy、前端生产构建与 API 分页测试通过。
- Linux x86_64 安装包通过插件能力与管理页面注册校验、进程内评分和 181 项模拟宿主 RPC 回归。覆盖 RPC v9 握手、调用上下文、超过 64 KiB 的错误详情、独立二进制错误正文、Base64 头值、256 KiB HTTP 正文分块和小窗口下的流式分片重组。
- 使用 v3.7.1 与 v3.7.2 的 x86_64 安装包共享模拟状态，确认跨 RPC 版本升级保留配置、计划、检测历史和指纹库，未重复执行已提交的任务。
- 两种架构均通过安装包摘要、资源和 ELF 校验。ARM64 交叉编译包在 QEMU 下通过 6 项回归，覆盖音频错误、被动检测、请求透传、分片流和回调调度。

验证使用模拟宿主和模拟账户，未连接生产环境。

---

# v3.7.1 本地验证

SDK 和官方打包器均来自 [CPR 3.70.0-rc.3](https://github.com/zyycn/codex-proxy-rs/commit/b55c84cc09514687134e5ab42fb395e0614f6346)。打包器拒绝 v3.7.0 的旧清单，接受新版的 `middleware v7` 和 `attempt` 阶段声明。RPC 协议仍为 7。

- 41 项 Rust 单元测试、1 项清单兼容性测试、格式检查、Clippy、前端生产构建和 API 分页测试通过。
- Linux x86_64 安装包通过全部 180 项模拟宿主 RPC 回归。被动检测覆盖 `account_relation` 的 `unknown`、`same` 和 `different`，换号后按实际账户分别计数。
- 使用 v3.7.0 与 v3.7.1 的 x86_64 安装包共享模拟状态，确认升级保留配置、计划、历史和指纹库，未重复检测。
- 两种架构均通过安装包摘要、资源和 ELF 校验。ARM64 交叉编译包通过 QEMU 下的 4 项测试，覆盖账户计数、请求透传、主动评分和被动触发复测。

未在真实 CPR 宿主安装或访问真实账户。3.70.0 正式版仅验证清单版本匹配。

---

# v2.3.0 本地验证

本次验证使用 Rust 1.99.1、CPR 3.68.0-rc.1 SDK 和同提交的打包工具。Linux x86_64 安装包通过资源摘要、ELF、管理协议和进程内评分验证。测试在模拟宿主执行，没有连接真实账户或生产数据库。本地未构建 ARM64。

- Rust 单元测试 35 项、清单兼容性 1 项及 Clippy 严格检查通过。
- 安装包解出的二进制通过 122 项 RPC 回归。覆盖优先级与并发、旧计划迁移、移组保护、复测自动移回、写入中断、存储轮换及回退。
- 前端在本地 Node 22.24 下完成类型检查、生产构建、API 分页测试和 Chromium 桌面及移动宽度回归。工作流仍使用 Node 24。
- 使用 2.2.1 和 2.3.0 安装包共享模拟状态，验证升级后保留配置、执行时间、历史和当前库。通过原始上游分片校验及应用检测器 `fcb574e118f6`，预计在线存储 10,395,386 字节，连续回退和显式清理后降级验证通过。

---

# v2.1.16 验证记录

宿主范围为 CPR `>=3.66.0-rc.0, <=3.66.0`。发布平台为 Linux x86_64 和 ARM64，要求 glibc 2.36+。

## 兼容性核对

插件 SDK 与官方打包工具固定到 [CPR v3.66.0-rc.1](https://github.com/zyycn/codex-proxy-rs/commit/c932b964fb39b9c32db4f8336c7712bcff37eb86)。插件协议仍为 7，私有状态声明保持不变。

前后端检测代码与 v2.1.15 相同。兼容性测试使用 SDK 解析清单，验证多个 3.66.0 RC、正式版和携带构建信息的版本均可匹配，并排除其他版本线。正式版尚未发布，已验证的范围限于清单匹配和 RC 的 SDK 合同。

插件不改写 CPR 运行设置，也不依赖 `same_account_transient_retry.max_retries`。过载回归使用 CPR 3.66.0-rc.1 的错误详情格式，验证错误码和等待时间仍能进入报告。

## 发布验证

GitHub Actions 负责构建两个 Linux 架构，并运行前端构建、Rust 检查、API 和打包后 RPC 检查。发布任务在两个架构构建成功并校验安装包及 SHA-256 后上传附件。

RPC 回归覆盖过载错误码触发、大型指纹库写入和回退、超出预算时保留已有版本。[发布工作流](https://github.com/Victor-Tau/cpr-jzjc/actions/workflows/build.yml)

## 历史验证

[2.1.13](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.13/docs/verification.md)、[2.1.12](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.12/docs/verification.md)、[2.1.11](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.11/docs/verification.md)、[2.1.10](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.10/docs/verification.md)、[2.1.9](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.9/docs/verification.md)、[2.1.8](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.8/docs/verification.md)、[2.1.7](https://github.com/Victor-Tau/cpr-jzjc/blob/v2.1.7/docs/verification.md)、[2.1.6](verification-v2.1.6.md)、[2.1.5](verification-v2.1.5.md)、[2.1.4](verification-v2.1.4.md)、[2.1.2](verification-v2.1.2.md)。
