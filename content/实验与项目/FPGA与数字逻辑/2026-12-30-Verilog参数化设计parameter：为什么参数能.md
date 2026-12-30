---
id: k-fpga-20261230-001
title: Verilog 参数化设计 parameter：为什么参数能让一个模块复用成不同位宽
type: 知识卡
domain: 实验与项目
subject: FPGA与数字逻辑
chapter: 第1章 Verilog 逻辑积木与参数化模块
tags: [Verilog, parameter, localparam, 参数化设计, 模块重用, $clog2]
source: 个人 Obsidian 小梅哥 FPGA 第 14 讲、第 15 讲（参数化设计实现模块重用）纪要整理
date: 2026-12-30
images: []
status: 未掌握
---

> **一句话结论**：`parameter` 是**编译/综合那一刻就写死、生成电路时不再改变的常量**（不是运行时能被 always 块修改的信号！）。把模块里关键的位宽、深度写成 `parameter` 后，上层例化时用 `#(.WIDTH(16))` 一传新值，综合工具就会按新参数**重新生成一套对应位宽的硬件电路**——一份代码复用出 8 位、16 位、32 位不同的计数器/存储器！

## 原理精讲

### 一、为什么需要参数化？（C 语言宏 vs Verilog parameter 的异同）

你在数字电路里写了一个 8 位加法器或者 4 深度 FIFO，现在另一个模块需要一个 16 位加法器、一个 256 深度 FIFO。笨办法是复制三份代码改数字——改到后来发现原代码有个 bug，得挨个改七八个文件，漏改一个就埋下大雷！聪明办法是写**一份参数化模块**，用参数把会变的部分抽出来。

Verilog 里的 `parameter` 和 C 语言的 `#define` 宏很像，都是**在编译/综合（elaboration，细化展开）阶段把参数替换进去确定下来**，但 `parameter` 有两大比宏更文明的地方：
1. **有明确的作用域（属于某个模块内部）**：这个模块里叫 `WIDTH`，隔壁模块也可以有个完全不同的 `WIDTH`，互不干扰；不像宏定义 `#define WIDTH 8` 从那一行往全文件全局扩散，换个名字撞宏痛苦死。
2. **可以在模块边界像接口一样传参**：声明在模块名后面的 `#( ... )` 参数列表里时，上层例化这个模块能通过 `#(.参数名(新值))` 直接给它赋新值，而不用去改子模块源文件！

**最重要的认知底线（初学者最常问）**：
> **parameter 在仿真运行/板子运行的时候能改吗？**
> **不能！绝对不能在 `always` 块里写 `WIDTH = 16;`！** 因为它不是一根 wire 或 reg 信号，不对应任何物理导线或触发器。在综合（Synthesis）工具把 Verilog 变成 LUT 和触发器网表的时候，`parameter` 的值早就定死了，**它决定了「搭几个触发器、几根线、多大的比较器」这个硬件结构本身**！板子通电运行时想动态改的是输入信号或控制寄存器，不是 parameter。

### 二、完整例子：参数化计数器模块 + 上层例化改参数（代码后逐行讲解）

```verilog
module counter_param #(
    parameter WIDTH = 8,                 // 参数1：计数器位宽，默认 8 位
    parameter MAX_CNT = (1 << WIDTH) - 1  // 参数2：最大计数值，默认由位宽算出满量程
)(
    input  wire             clk,
    input  wire             rst_n,
    input  wire             en,
    output reg  [WIDTH-1:0] cnt_out
);
    // 局部参数：只允许模块内部用，上层不能通过 #() 覆盖它
    localparam HALF_CNT = MAX_CNT / 2;

    always @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            cnt_out <= {WIDTH{1'b0}};    // 全 0 复位：位拼接复制 {WIDTH{...}} 随 WIDTH 自动伸缩
        end else if (en) begin
            if (cnt_out >= MAX_CNT[WIDTH-1:0])
                cnt_out <= {WIDTH{1'b0}};
            else
                cnt_out <= cnt_out + 1'b1;
        end
    end
endmodule
```

**逐行/逐段看懂这段代码**：
1. `module counter_param #(`：`#(...)` 在模块名后面紧跟括号，叫**参数声明区**（ANSI 风格，Verilog-2001 标准写法，强烈推荐！比老式的模块体内写 `parameter` 再外层 defparam 清爽规范得多）。
2. `parameter WIDTH = 8`：声明位宽参数并给默认值 8（上层例化不传新值时就按 8 位综合）。
3. `parameter MAX_CNT = (1 << WIDTH) - 1`：第二个参数**引用第一个参数计算得出**（比如 WIDTH=8 时算得 `1<<8 - 1 = 255`）。这样上层只传 `WIDTH`，最大值自动跟着算好，不用用户同时填两个还得操心填一不一致！
4. `localparam HALF_CNT = MAX_CNT / 2;`：`localparam`（局部参数）——它也是编译期常量，但**不能被上层例化时用 `#(.HALF_CNT(...))` 强行覆盖**！什么时候用 `localparam`？当你希望这个值是**由内部参数严格派生、不允许外部乱改破坏一致性**的量时（例如由 `WIDTH` 算出的内部地址位宽 `localparam ADDR_W = $clog2(DEPTH);`，外部如果把地址位宽强行改小反而寻址越界出 bug！）。
5. `output reg [WIDTH-1:0] cnt_out`：端口位宽也是 `[WIDTH-1:0]`，参数改 16 端口自动变成 `[15:0]`！这就是参数化的威力：**内部寄存器位宽、比较常数位宽、端口位宽全部跟着参数走，没有一处写死的 `[7:0]`**。
6. `cnt_out <= {WIDTH{1'b0}};`：位拼接复制运算符 `{N{...}}` 把 `1'b0` 复制 `WIDTH` 次，WIDTH=8 就是 `8'b0000_0000`、WIDTH=32 就是 32 位全 0，位宽自适应不会截断报警告。

### 三、上层例化怎么传参？三种方式与硬件结果对比

```verilog
// 上层模块（顶层）
module top_module (
    input  wire        clk,
    input  wire        rst_n,
    output wire [7:0]  cnt_8bit,
    output wire [15:0] cnt_16bit
);
    // 方式一：内联具名参数重定义（★ 现代 Verilog 最推荐写法 ★）
    counter_param #(
        .WIDTH(8),          // 具名指定 WIDTH = 8（MAX_CNT 没写就用默认公式自动算 255）
        .MAX_CNT(99)        // 顺便把最大值改成 99（模 100 计数器 0~99）
    ) u_cnt_8 (
        .clk(clk), .rst_n(rst_n), .en(1'b1), .cnt_out(cnt_8bit)
    );

    // 方式二：位置顺序参数传递（跟函数位置参数一样按顺序填，不推荐参数多时容易对错位置）
    counter_param #(16, 1000) u_cnt_16 (
        .clk(clk), .rst_n(rst_n), .en(1'b1), .cnt_out(cnt_16bit)
    );
endmodule
```

**代码讲解**：
- **方式一 `#(.WIDTH(8), .MAX_CNT(99))`**：和端口连接 `.clk(clk)` 语法长得一模一样！`.参数名(值)` 只写想改的，没写的参数（比如没改某个参数）继续用子模块声明时的默认值。**强烈推荐具名写法**：可读性极强、以后子模块新增参数插在中间也不会把原有的位置传参顺序搞乱！
- 上层例化了**两次** `counter_param`：第一次生成 8 位输出计数到 99 归零的电路（8 个触发器 + 模 100 比较器），第二次生成 16 位输出计数到 1000 归零的电路（16 个触发器 + 模 1000 比较器）——**小梅哥第 15 讲实验结论「例化几次就消耗几倍资源」**：参数化模块每例化一次，综合器就按那一次给的参数独立生成一套独立硬件实例，不会因为两次例化的是同一个 module 就共用电路（除非是更高层显式调度时间复用，默认就是空间展开硬件翻倍）！
- **方式三（测试平台专用，了解即可）：`defparam` 层次路径重定义**
  在老代码或某些 Testbench 里会看到这样的写法：
  `defparam u_tb.u_dut.WIDTH = 16;`
  它是从 Testbench 顶层按层级路径指名道姓去改内部某个实例的参数。小梅哥第 14 讲的实验专门对比过 `defparam`：**在仿真（Testbench）里它能改模块行为让仿真结果跟着变，但在 Vivado 综合成硬件网表时，`defparam` 往往不被支持或行为与预期不一致（有些工具直接忽略或报 warning）**！而且跨层级 `defparam` 把模块内部细节暴露给外部硬改，一旦内部改了实例名就失效，属于 Verilog 里的「过时危险操作」——**课设和工程代码统一只用模块声明 `#(parameter ...)` + 例化 `#(.PARAM(val))` 这一种内联重定义方式，仿真加速修改参数也建议写成 TB 自己的 parameter 传给例化 `#()`**！

### 四、`$clog2` 系统函数：参数化设计神器

写 FIFO 或存储器时，深度 `DEPTH` 参数化为比如 20，地址位宽需要几位？地址要能从 0 编到 19 共 20 个地址，需要 $\lceil\log_2 20\rceil=5$ 位（因为 4 位最多编 16 个不够，5 位能编 32 个）。
Verilog-2005 之后内置系统函数 **`$clog2(x)`** 就是**向上取整以 2 为底的对数**（计算「表示 0~x-1 共 x 个状态最少需要几个 bit」，当 x 恰好是 2 的幂如 8 时 `$clog2(8)=3`，x=20 时 `$clog2(20)=5`）：
`localparam ADDR_WIDTH = $clog2(DEPTH);`
这样深度参数改成任意数 `DEPTH=50`，地址位宽自动算出 `6` 位，不会再手写死 `[3:0]` 导致深度超过 16 就溢出！（注意 `$clog2` 在参数声明表达式里由综合器在 elaboration 阶段直接算出整数常量，不消耗任何硬件逻辑门！）

## 个人笔记整理

*（整理自个人 Obsidian《小梅哥FPGA第14讲纪要-Verilog参数化设计》）*

### 四、参数化改造三步走

新建 `ledrun3`，复制 ledrun2 代码改模块名（同工程不能有两个同名模块）：
```verilog
// 第1步：模块内定义参数（默认值=板级所需）
parameter mCount = 25000000 - 1;
// m = Max, Count = Counter → 计数器最大值

// 第2步：把两处 25000000-1 全部换成 mCount
else if(counter == mCount) counter <= 0;
...
else if(counter == mCount) ...
```
- 写成 `25000000 - 1` 比直接写 24999999 更好理解，两者等价
- parameter 是关键字（写完变红）
- 很像 C 语言里的**宏定义 #define**

### 八、第二种写法：#() 内联重定义

把 defparam 注释掉，改在**例化时**用井号括号传参：
```verilog
ledrun3 #(
    .mCount(25000 - 1)
) ledrun3_inst0 (
    .clk(clk),
    .rst_n(rst_n),
    .led(led)
);
```
- 仿真结果与 defparam 版本完全一致（500μs 高电平）
- 同样不影响实际电路生成
- 两种写法效果没有区别，只是不同场合下某一种更直观——像十进制/十六进制/二进制表达同一个值
- **重要预告**：在实际上层模块例化时用 `#(...)` 重定义参数，是**可以直接对编译和生成 Bit 文件生效的**（与 TB 不同）！后面课程会讲

*（整理自个人 Obsidian《小梅哥FPGA第15讲纪要-参数化设计实现模块重用》）*

### 四、常规写法 vs 参数化重用写法

#### 4.1 常规写法：4 个独立计数器

在一个模块里写 4 个计数器，各设不同最大值，各驱动一个 LED。功能正确，但代码重复、不灵活。

#### 4.2 参数化重用写法（本讲核心思路）

1. **写一个单 LED 闪烁模块**（led_trigger），计数器最大值用 `parameter mCount` 定义，默认值 = 25,000,000 - 1
2. **创建上层模块**（led_trigger4），将 led_trigger 例化 4 次
3. 在上层例化时用 `#()` 重定义每个实例的 mCount 为所需值
4. 上层 LED 声明为 `wire`（由子模块输出驱动，上层只过路）

**关键代码结构**：
```verilog
// 底层：单个LED闪烁模块
module led_trigger(Clk, Reset_n, Led);
    input Clk, Reset_n;
    output reg Led;
    parameter mCount = 25000000 - 1;  // 默认值=板级1Hz
    reg [25:0] counter;
    always@(posedge Clk or negedge Reset_n)
        if(!Reset_n) begin
            counter <= 0;
            Led <= 0;
        end
        else if(counter == mCount) begin
            counter <= 0;
            Led <= ~Led;
        end
        else
            counter <= counter + 1'd1;
endmodule
``````verilog
// 上层：例化4次 + 参数重定义
module led_trigger4(Clk, Reset_n, Led);
    input Clk, Reset_n;
    output wire [3:0] Led;  // wire！由子模块驱动

    // inst0：不重定义，使用默认值 25,000,000-1 → 1Hz
    led_trigger inst0(
        .Clk(Clk), .Reset_n(Reset_n), .Led(Led[0])
    );

    // inst1：重定义为 12,500,000-1 → 2Hz
    led_trigger #(.mCount(12500000 - 1)) inst1(
        .Clk(Clk), .Reset_n(Reset_n), .Led(Led[1])
    );

    // inst2：重定义为 6,250,000-1 → 4Hz
    led_trigger #(.mCount(6250000 - 1)) inst2(
        .Clk(Clk), .Reset_n(Reset_n), .Led(Led[2])
    );

    // inst3：重定义为 2,500,000-1 → 10Hz
    led_trigger #(.mCount(2500000 - 1)) inst3(
        .Clk(Clk), .Reset_n(Reset_n), .Led(Led[3])
    );
endmodule
```
### 5.1  上层例化时 #() 重定义会真正改变电路

与上一讲 TB 中用 `#()` 只影响仿真不同，**在上层设计模块中例化子模块时用 `#()` 重定义参数，会真正参与综合，改变生成的电路**。这是本讲最重要的结论。

- TB 中的 `#()` / `defparam` → 只影响仿真（TB 不参与综合）
- 上层设计中的 `#()` → 真正改变生成的电路

## 易错点

- 在 `always` 块里给 `parameter` 赋值：parameter 是编译期常量，综合器直接报错（像给常量数字 5 赋值一样荒谬），运行时能改的是 `reg`/`logic` 信号或配置寄存器。
- 把 `parameter` 和 `localparam` 混用：希望外部能改的参数放 `parameter`，由其它参数推导出来不允许外部覆盖的内部派生尺寸用 `localparam`，防止外部传参把内部一致性破坏。
- 依赖 `defparam` 去改硬件模块参数：仿真或许有效但综合到硬件时工具链处理不一致，工程代码一律用例化 `#(.参数名(值))` 内联传参。
- 参数化模块端口位宽忘了用参数而是写死 `[7:0]`，或者常量 `8'd255` 写死后参数改成 16 位时比较值还是 255：所有跟参数相关的位宽和极值常量都要跟着参数表达式走。

## 举一反三

<details>
<summary>第 1 题（点击展开提示与解答）</summary>

**题目**：某同学写了一个参数化 PWM 模块，声明为 `module pwm_gen #(parameter CNT_W = 16)(input clk, input rst_n, input [CNT_W-1:0] duty, output reg pwm_out);`，内部定义 `reg [CNT_W-1:0] cnt;`。现在顶层需要两路 PWM：第一路计数位宽 12 位，第二路计数位宽 10 位，且第二路例化时想把 `CNT_W` 改成 10。请写出顶层这两路例化的代码（端口名可自拟补充 clk/rst_n/duty/pwm_out），并回答：这两路在综合后消耗的内部计数触发器数量一共是多少个（假设其余逻辑忽略）？

**提示与解答**：**例化代码**（全部用 `#(...)` 具名内联重定义）：
```verilog
// 第一路：12 位计数器，duty 端口相应声明为 [11:0]\nwire [11:0] duty_1;\nwire        pwm_1;\npwm_gen #(
    .CNT_W(12)
) u_pwm_1 (
    .clk     (clk),
    .rst_n   (rst_n),
    .duty    (duty_1),
    .pwm_out (pwm_1)
);

// 第二路：10 位计数器，duty 端口相应声明为 [9:0]\nwire [9:0] duty_2;\nwire       pwm_2;\npwm_gen #(
    .CNT_W(10)
) u_pwm_2 (
    .clk     (clk),
    .rst_n   (rst_n),
    .duty    (duty_2),
    .pwm_out (pwm_2)
);
```
（注意外部连线 `duty_1` 必须声明 `[11:0]`、`duty_2` 声明 `[9:0]`，如果端口参数改了外部连线位宽没改，Vivado 会报位宽不匹配 Critical Warning，高位被截掉或补零！）

**触发器数量计算**：
模块内部计数寄存器声明是 `reg [CNT_W-1:0] cnt;`（位宽等于 `CNT_W`），参数 `CNT_W` 在综合时把每个实例的 `cnt` 固化为对应位宽的寄存器组：
- 第 1 路 `CNT_W=12` → `cnt` 占 **12 个触发器**；
- 第 2 路 `CNT_W=10` → `cnt` 占 **10 个触发器**。
一共消耗 **$12 + 10 = \mathbf{22}$ 个计数触发器**（验证了「例化几次就独立生成几份硬件、资源按各自参数实际消耗」的原理）。

</details>
