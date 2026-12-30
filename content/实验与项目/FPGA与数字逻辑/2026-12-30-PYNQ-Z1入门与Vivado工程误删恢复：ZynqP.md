---
id: n-fpga-20261230-001
title: PYNQ-Z1 入门与 Vivado 工程误删恢复：Zynq PS/PL 分工与重建要点
type: 笔记
domain: 实验与项目
subject: FPGA与数字逻辑
chapter: 第3章 Vivado 仿真调试与工程约束
tags: [PYNQ-Z1, Zynq, PS与PL, Overlay, Vivado工程恢复, jou日志]
source: 个人 Obsidian《PYNQ-Z1零基础入门教程》《Vivado工程误删恢复与重建》整理
date: 2026-12-30
images: []
status: 未掌握
---

> **一句话结论**：Zynq 芯片（PYNQ-Z1 的核心）是「**一颗芯片里既塞了一个 ARM 小电脑（PS，处理系统），又塞了一块 FPGA 可编程逻辑布（PL）**」：PS 端跑 Linux/Python 写控制逻辑和算法上位机，PL 端跑高速并行硬件电路做实时加速，两边通过 AXI 总线互通；而误删 `.xpr` 工程文件千万别手写 XML 重建——去 `%APPDATA%\Xilinx\Vivado\` 翻 `vivado_*.backup.jou` 日志里记录的 Tcl 命令批量重放恢复！

## 原理精讲

### 一、PYNQ-Z1 为什么既像电脑又像 FPGA？（PS 与 PL 分工）

PYNQ-Z1 开发板搭载的是 Xilinx **Zynq-7000** 系列 SoC 芯片（具体型号 `xc7z020clg400-1`），它跟你以前用的纯 FPGA（比如 Artix-7 纯逻辑芯片）最大的不同是：**它不是只有可编程逻辑门阵列，而是把一颗完整的 ARM 处理器系统做进了同一块硅片里，分成左右两半区域**：

| 对比维度 | **PS（Processing System，处理系统）** | **PL（Programmable Logic，可编程逻辑）** |
| --- | --- | --- |
| 物理本质 | **硬核 ARM 处理器**（Zynq-7000 里是双核 ARM Cortex-A9，主频可达 650 MHz 或 1GHz，带 L1/L2 缓存、硬件 DDR3 内存控制器、USB、以太网 MAC、SD 卡控制器等固定硅片电路） | **软核可编程逻辑阵列**（跟普通 Artix-7 FPGA 一样的 LUT、触发器 FF、Block RAM、DSP48 乘法器、可编程互联走线） |
| 怎么工作 | 像电脑 CPU 一样**按指令顺序执行软件程序**——可以裸机跑 C（Vitis SDK），也可以跑 **Linux 操作系统**！PYNQ 框架就是在 ARM 核上跑一个精简 Linux + Python 解释器 + Jupyter Notebook | 没有 CPU 概念，靠你在 Vivado 里写的 Verilog 代码**描述并行电路连接**，所有逻辑单元同一时刻并发运行 |
| 擅长干什么 | **控制流复杂、串行逻辑多、网络协议栈、文件系统、人机交互、跑 Python 脚本调包**（NumPy 算矩阵、OpenCV 读图、读传感器驱动协议） | **高度并行、低延迟、固定重复的高速运算与精确硬件时序**（比如实时 FIR 滤波、FFT、视频像素流处理、多路电机 PWM、高速接口采集——1 拍并行算几百个数） |
| 开发语言 | Python、C / C++（在 PS 上跑程序） | Verilog / SystemVerilog / VHDL，或 HLS（用 C++ 高层次综合生成 PL 电路） |

**一句话选型直觉**：需要跑操作系统、联网、读文件、写 Python 快速验证算法的部分交给 **PS**；需要每微秒精确响应、成百上千数据同时并行处理的部分做成电路放到 **PL**。别把 PS 的 ARM 当高速并行信号处理器硬用 Python 跑大数据实时流（Python 在 ARM 上跑循环很慢，微秒级实时必须交给 PL 硬件电路！）。

### 二、PYNQ 框架怎么把 Python 和 PL 硬件连起来？（Overlay 与 AXI 总线）

传统 FPGA 开发流程是：写 Verilog → Vivado 生成 `.bit` 比特流文件 → 用硬件下载器烧进 FPGA 芯片 → 板子电路就固定了。要在 FPGA 上改一点逻辑，得重新综合（十几分钟）再烧一次，想用 Python 读一下电路中间寄存器还得自己写串口/UART 协议拼包，非常折腾。

**PYNQ 的核心魔法叫 `Overlay`（硬件覆盖层 / 比特流覆盖）**：
1. **两边硬件连接桥梁是 AXI 总线（Advanced eXtensible Interface）**：Zynq 芯片内部预先在 PS 和 PL 之间铺设好了专用的物理高速总线通道（常见的叫 **AXI GP 通用端口** 和 **AXI HP 高性能端口**）。PS 端的 ARM 处理器可以像访问自己内存地址一样（叫 **MMIO 内存映射输入输出**），往分配给 PL 侧某个 IP 核的一段物理地址（比如 `0x43C0_0000`）写数据或读数据，AXI 总线自动把读写请求路由到 PL 里对应你设计的 IP 寄存器上！
2. **`.bit` + `.hwh` 一对搭档文件**：
   - `.bit` 文件：你的 PL 硬件设计生成的**比特流**（决定 PL 的 LUT 怎么连线）；
   - `.hwh` 文件（HWH = Hardware Handoff 硬件交接描述文件，XML 格式）：Vivado 生成比特流时一起导出的**「PL 侧电路说明书」**——里面详细记录了你在 Block Design 里例化了哪些 IP 模块、每个 IP 叫什么名字、它映射在 PS 总线上的**物理基地址（Base Address）**是多少、占多大地址范围、有哪些寄存器！
3. **Python 里的神操作（几行代码体验）**：
   ```python
   from pynq import Overlay
   from pynq import MMIO

   # 1. 一行代码把比特流下载到 PL 配置 PL 硬件，同时自动解析同目录下的 .hwh 说明书
   ol = Overlay("my_design.bit")

   # 2. 查看 overlay 里包含哪些 IP 模块（按名字访问）
   print(ol.ip_dict.keys())   # 比如看到 'axi_gpio_0'

   # 3. 像操作对象属性一样直接读写 PL 里的 IP 寄存器（底层自动用物理地址做 MMIO 读写！）
   gpio_ip = ol.axi_gpio_0
   gpio_ip.write(0x0, 0xFF)    # 往该 IP 偏移地址 0x0 的数据寄存器写 0xFF（点亮 LED）
   val = gpio_ip.read(0x0)     # 读回当前寄存器值
   ```
   **为什么 Python 写 `ol.axi_gpio_0` 就能直接操作 PL 里的 GPIO？**
   `Overlay` 加载 `.bit` 时顺带读了同目录下的 `.hwh`，查到了 `axi_gpio_0` 被 Vivado 地址编辑器分配到了哪段物理地址（例如基地址 `0x4120_0000`），然后在后台帮你建好 MMIO 映射对象。你调 `write` 时 PYNQ 底层驱动（通过 Linux `/dev/mem` 或专用内存驱动）直接把 `0x4120_0000 + 偏移` 这个物理地址写入对应值，AXI 总线硬件就把这次写操作送到了 PL 里 GPIO IP 核的数据寄存器，引脚电平立刻改变！**不用重烧整个 PS 系统，换一个 `.bit` 文件几秒就能动态重构 PL 硬件逻辑**——这就是 PYNQ「让 Python 程序员像调库一样调用 FPGA 硬件加速」的核心思想！

### 三、Vivado 工程误删恢复：`.xpr` 丢了怎么救（严格按你笔记里的实战流程）

先认清一个事实：**`.xpr` 文件只是 Vivado 用来记录「这个工程用哪个器件型号、包含哪几个源文件路径、顶层模块叫啥、哪些约束文件启用」的工程清单 XML 文件**，你的 `.v` 源码、`.xdc` 约束、`testbench` 才是灵魂！
很多同学误删 `.xpr` 后在网上搜「怎么手写 XML 重建 .xpr」——**千万别手写！** `.xpr` 内部 XML 格式版本复杂且跟 Vivado 内部数据库 UUID 绑定，手写极容易打不开或报工程损坏。按你笔记里验证过的正确恢复优先级走：

**第 1 步：立即止损与找备份**
- **立刻停止往原磁盘分区大量写入新文件**（防新数据覆盖误删文件的磁盘簇），先看回收站有没有 `.xpr` 以及整个工程文件夹；检查云同步盘历史版本或本地备份（Windows 文件历史记录）。
- **搞清楚一个心态底线**：如果你的 `.v`、`.xdc` 源码文件本身也一起没了，仅靠 `.jou` 日志只能找回**工程结构和文件名**而找不回源码内容（`.jou` 里不存你的代码正文，只存你执行过什么命令和文件路径！）。所以下面第 2 步恢复的是**工程配置文件（`.xpr`）和工程骨架**——如果源码还在（比如源码单独放在别的目录没被一起删、或编译缓存 `.runs` 里还有复制副本），这一步就能完整救活！

**第 2 步（核心宝藏）：从 Vivado 自动备份日志里挖出当时的 Tcl 命令重放重建**
Vivado 每次运行都会默默把你敲过的（或在 GUI 点了按钮自动翻译成的）Tcl 命令写进日志文件里！这些日志放在电脑的用户目录下：
- 目录路径：Windows 下 **`%APPDATA%\Xilinx\Vivado\`**（在文件资源管理器地址栏直接输入这个路径回车即可打开，对应类似 `Users\<用户名>\AppData\Roaming\Xilinx\Vivado\`）；
- 找里面名为 **`vivado_*.backup.jou`** 和 **`vivado_*.backup.log`** 的文件（Vivado 每次启动会把上一次的 `vivado.jou` 和 `vivado.log` 备份成 `.backup.jou`、`.backup.log`，日期时间最新的那一份就是你误删前最后一次操作工程留下的完整命令记录！）。
- 用文本编辑器（VSCode / Notepad++）打开 `.backup.jou`，按时间顺序翻，你能找到一长串原原本本记录下来的 **Tcl 命令**，例如：
  - `create_project ...`（创建工程时用的器件型号，比如你笔记里当时确认的 `xc7z020clg400-1`，以及 Vivado 版本 2024.1）；
  - `add_files ...`（把哪些 `.v` 源文件、`.xdc` 约束文件、IP `.xci` 文件加进了工程，**连原文件的磁盘绝对路径都在里面写着**！）；
  - `set_property top ...`（顶层模块叫什么名字）；
  - `launch_runs synth_1` / `write_bitstream`（编译到哪一步了）。

**第 3 步：保留找回的源文件，用 Tcl 脚本批量重建（不要手写 XPR XML）**
- 先把找到的 `.v/.sv/.xdc` 源文件确认都在（如果原目录还在，核对 `.jou` 里 `add_files` 指向的路径是否还能找到文件），按整洁目录结构重新组织（笔记里推荐的清爽结构）：
  ```text
  project_name/
  ├── src/            # 放可综合设计源文件 .v
  ├── sim/            # 放仿真 testbench 文件
  ├── constraints/    # 放 .xdc 约束文件
  └── vivado/         # 放 Vivado 生成的工程文件（.xpr 放这里，跟源码目录隔开，误删清理也方便）
  ```
- 打开 Vivado 底部的 **Tcl Console（Tcl 控制台）**，或者把从 `.backup.jou` 里提取出来的有效 `create_project`、`add_files`、`set_property top` 等命令整理成一个 `.tcl` 脚本文件，在 Tcl 控制台输入 `source rebuild_project.tcl` 一键批量执行——Vivado 会按当初的器件、源文件列表、顶层模块自动重新生成一个全新的、格式完全标准的 `.xpr` 工程！

**第 4 步：严格按笔记里的「验证标准」验收（不能打开了就算成功！）**
笔记里给了三条硬核验证线，逐条过关才算真恢复：
1. **`.xpr` 能被当前版本 Vivado 正常打开**（注意如果原工程是 2024.1 版建的，尽量用同版本打开避免版本降级/升级导致 IP 核需要升级锁定）；
2. **RTL 综合 `synth_design -rtl` 0 Error、0 Critical Warning**（在 Tcl 控制台输入 `synth_design -rtl -top <你的顶层名> -part <你的器件型号>` 快速做 elaboration 检查，秒级确认所有源文件模块端口都对齐）；
3. **Testbench 能完成行为仿真并正常 `$finish` 跑完**（确认仿真源文件也加进了 `sim_1` 集合，功能逻辑没丢）；
4. 若带板级引脚约束，再跑实现和生成比特流上板验证。
**严谨表述边界**：如果源码本身找不回（比如只能从旧综合缓存里翻出网表 `.dcp` 或残留副本），恢复后的工程只能称为「**功能等价重建**」，不能声称「逐字节 100% 原工程恢复」——做实验报告或复盘汇报时写清楚这一点更专业！

**第 5 步：从根上防再犯（命名与目录纪律）**
- **文件名与工程名用全小写 `snake_case`（下划线分隔）**：不要用连字符 `-` 或数字开头（比如笔记里点名的 `3-8proj` 不规范，改成 `decoder_3_8`），也不要手滑拼错单词（`pratice` → `practice`）；Verilog 模块名、文件名、顶层名尽量保持一致。
- **源码与 `.xpr` 工程目录分离 + Git 定期提交**：源码放 `src/`、约束放 `constraints/`、仿真放 `sim/`，把生成的 `vivado/` 工程缓存目录加进 `.gitignore`（只跟踪 `.tcl` 建工程脚本或 `src/constraints`），就算把整个 `vivado/` 目录删了，跑一句 `vivado -mode batch -source create_project.tcl` 几分钟全自动重建！

## 个人笔记整理

*（整理自个人 Obsidian《Vivado工程误删恢复与重建》）*

来源：2026-08-21，Codex

### 恢复优先级

1. 立即停止向原磁盘大量写入，先检查回收站、备份、同步盘和文件历史记录。
2. 查找 Vivado 用户目录中的 `vivado_*.backup.jou` 与 `vivado_*.backup.log`。
3. 从日志提取原工程路径、器件型号、顶层模块、源文件名、约束文件名和运行结果。
4. 保留找回的 `.v/.sv/.xdc`，用 Tcl 批量重建 `.xpr`，不要手写或复制不匹配的 XPR XML。
5. 对重建工程执行 RTL 综合和行为仿真，确认不是空工程。

### 本次可复用证据

- Vivado 备份日志目录：`%APPDATA%\Xilinx\Vivado\`
- 日志可出现 `create_project`、`add_files`、`set_property top`、器件 Part 和 bitstream 路径。
- 本次从日志确认原项目使用 `xc7z020clg400-1`，Vivado 版本为 2024.1。
- 回收站没有记录时，只能把结果标为“功能等价重建”，不能声称逐字节恢复。

### 推荐目录结构
```text
project_name/
├─ src/
├─ sim/
├─ constraints/
└─ vivado/
   └─ project_name.xpr
```
工程名、顶层模块名和主要源文件名统一使用小写 `snake_case`。避免 `3-8proj` 这类包含连字符、数字开头且含义不清的名称，推荐 `decoder_3_8`；`pratice` 应改为 `practice`。

### 验证标准

- `.xpr` 可被当前 Vivado 打开。
- `synth_design -rtl` 为 0 Error、0 Critical Warning。
- Testbench 能完成行为仿真并正常 `$finish`。
- 有板级约束的工程再执行实现、生成 bitstream 和上板验证。

*（整理自个人 Obsidian《PYNQ-Z1零基础入门教程》）*

### 2 . PYNQ-Z1 为什么既像电脑又像 FPGA

PYNQ-Z1 上的 Zynq-7020 可以想象成住在同一栋房子里的两位搭档：

- **PS（Processing System）**：双核 ARM Cortex-A9，负责运行 Linux、Python、网络和文件系统；
- **PL（Programmable Logic）**：FPGA 可编程逻辑，负责并行、实时、低延迟的硬件任务；
- **AXI 总线**：两者之间的高速公路。

一个图像处理例子：ARM 从网络或 SD 卡取得图片，FPGA 流水线同时处理很多像素，ARM 再显示或保存结果。

#### PYNQ 是什么

**PYNQ 不是另一种 FPGA 芯片**，而是运行在 Zynq 上的软件框架。它把 Linux、Python、Jupyter Notebook 和 FPGA Overlay 组合起来，让你可以在浏览器里用 Python 控制已经设计好的硬件。

#### Overlay 是什么

Overlay 可理解为“可更换的硬件功能包”。常见内容包括：

- `.bit`：真正配置 PL 的 bitstream；
- `.hwh`：硬件结构、寄存器地址等说明；
- Python 驱动和 Notebook：让人方便地控制硬件。

Python 并没有替代 Verilog。Python 主要负责**控制**；真正需要定制并行电路时，仍通常用 Vivado、Verilog/VHDL、Block Design 或 HLS 生成 Overlay。

#### 先认识板上的“家当”

- Zynq-7020：双核 ARM Cortex-A9 + FPGA 可编程逻辑；
- 512 MB DDR3：Linux 和程序运行时使用的内存；
- MicroSD 卡槽：存放启动镜像和文件系统；
- 千兆以太网口：访问 Jupyter、SSH 和传输数据；
- HDMI 输入/输出：适合视频采集与处理实验；
- 4 个普通 LED、2 个 RGB LED、4 个按键、2 个滑动开关；
- 2 个 Pmod、Arduino/ChipKIT 扩展接口；
- J14 Micro-USB：供电、JTAG 下载和 UART 调试。

具体引脚、电压和跳线必须以官方参考手册为准。FPGA I/O 通常不能承受 5 V，连接外部模块前先核对电平。

---

### 8 . 第二条路线：把它当普通 FPGA 使用

PYNQ-Z1 完全可以学习传统 FPGA 流程：

1. 安装与教程匹配的 Vivado；
2. 安装 PYNQ-Z1 board files，或直接选择器件 `xc7z020clg400-1`；
3. 新建 RTL 工程；
4. 写 Verilog 点灯模块；
5. 写 XDC 管脚约束；
6. 写 testbench 做行为仿真；
7. 综合、实现、检查时序、生成 bitstream；
8. 连接 J14 USB-JTAG，在 Hardware Manager 中打开目标并下载 `.bit`；
9. 断电后观察配置消失，理解 FPGA 易失性；
10. 之后再学习 SD/QSPI 的持久启动。

#### 点灯时你真正设计了什么

若直接把时钟接到 LED，人眼看不到高速变化。通常用计数器对时钟分频：每个时钟计数加一，取高位驱动 LED。计数器是一长排触发器，进位逻辑由 LUT 实现。这就是”代码变成电路”的直观例子。

---

## 易错点

- 误删 `.xpr` 后手写 XML 拼 `.xpr` 文件：内部版本字段和引用结构极易出错，应从 `%APPDATA%\\Xilinx\\Vivado\\` 下的 `vivado_*.backup.jou` 里提取 Tcl 命令重放 `source` 重建标准工程。
- 以为 `.jou` 日志里保存了 Verilog 源码内容：`.jou` 只保存执行过的命令与文件路径，不保存代码正文——源码丢了 `.jou` 救不回正文，必须平时用 Git 或异地备份源码！
- 把重放旧 `add_files` 命令指向不存在原路径当成重建成功：重放后必须跑 RTL 综合检查（0 Error / 0 Critical Warning）和行为仿真 `$finish` 验证不是空壳或缺失模块工程。
- 在 PYNQ 里只把 `.bit` 文件拷进板子而漏拷同名的 `.hwh` 文件：`Overlay` 没有 `.hwh` 就不知道各 IP 的基地址映射，无法直接用属性名访问 PL IP 寄存器，必须 `.bit` 和 `.hwh` 同名同目录一起放！

## 举一反三

<details>
<summary>第 1 题（点击展开提示与解答）</summary>

**题目**：你清理桌面时把某个 Zynq 工程整个 `vivado_project/` 文件夹（包含里面的 `.xpr`）彻底删掉了（清空了回收站）。好消息是你平时把 Verilog 源码放在外面的 `fpga_code\src\`、约束放在 `fpga_code\con\` 两个独立文件夹里**完好无损**。（1）写出恢复该 Vivado 工程的完整步骤（重点说明去哪里找什么文件、提取什么信息、用什么方式重建）；（2）重建后你会依次执行哪些检查确认工程真正恢复可用了？

**提示与解答**：（1）**恢复步骤**：
① **保护现场**：立即停止向 C 盘（日志所在盘）和原工程盘大量写入新文件，避免覆盖磁盘残留。
② **查找 Vivado 自动备份日志**：在文件资源管理器地址栏输入 **`%APPDATA%\Xilinx\Vivado\`** 打开目录，找到修改日期与误删前最后一次打开工程吻合的 **`vivado_*.backup.jou`** 和 **`vivado_*.backup.log`** 文件，复制到安全文件夹里备份留底，用文本编辑器打开。
③ **从日志里提取关键 Tcl 命令信息**：搜索并提取当初的 `create_project` 命令（重点拿到**器件完整型号 Part**，如 `xc7z020clg400-1`，以及工程名和 Vivado 版本号）、所有 `add_files` 命令（核对原命令引用的 `.v` / `.xdc` 路径，并把路径对应到你现存完好的 `fpga_code\src\` 和 `fpga_code\con\` 实际路径上；若有 IP 核 `.xci` 也需找到并添加）、`set_property top ...`（顶层模块名）、以及仿真相关 `add_files -fileset sim_1 ...` 命令。
④ **按规范目录用 Tcl 批量重建（不手写 XPR XML）**：建立干净的工程存放目录（如 `rebuilt/vivado/`、`rebuilt/src/`、`rebuilt/constraints/`、`rebuilt/sim/`），将有效命令整理成一个 `rebuild.tcl` 脚本（把 `create_project -part <器件型号>`、`add_files -norecurse {源文件列表}`、`add_files -fileset constrs_1 -norecurse {约束文件列表}`、`set_property top <顶层名> [current_fileset]` 写进去），打开 Vivado 2024.1（与原工程同版本）在 Tcl Console 里执行 `source rebuild.tcl` 自动生成标准 `.xpr` 工程。

（2）**验收检查依次执行**：
① 确认 `.xpr` 能在 Vivado 里正常打开不报 XML 损坏，Source 窗口里源文件无问号丢失图标，顶层模块设置正确，器件型号与原工程一致；
② 在 Tcl Console 执行 RTL 详细检查/综合 `synth_design -rtl -top <顶层模块名> -part <器件型号>`，确认 **0 Error、0 Critical Warning**（若报缺子模块说明漏了某个 `.v` 文件或 IP `.xci` 没加回来，继续对照 `.jou` 里的 `add_files` 补全，直到干净）；
③ 把测试平台 Testbench 确认加到 `sim_1` 仿真集合并设为仿真顶层，跑行为仿真确认能正常执行到 `$finish` 且关键波形激励符合预期（确认不只是能综合的「空壳工程」）；
④ 执行完整 `synth_1` → `impl_1` → `generate bitstream`，确认 `.bit` 比特流成功生成（若原板在手可下载验证功能）。报告里如实描述为工程恢复重建。

</details>
