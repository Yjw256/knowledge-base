---
id: k-weiji-20270102-012
title: BIU 与 EU 怎么分工：IP 在 BIU、偏移寄存器在 EU、CS:IP 与 SS:SP 的配对
type: 知识卡
domain: 大学课程
subject: 微机原理与接口技术
chapter: 第2章 8086/8088 微处理器
tags: [BIU, EU, IP, CS, SS, SP, 指令队列, 段寄存器]
source: 对话答疑（BIU 是什么；IP 是偏移地址放哪；BX/SI/DI 做偏移；SS、SP、SS:SP 是什么）
date: 2027-01-02
images: []
status: 未掌握
---

> **一句话结论**：8086 分为 **BIU（总线接口单元）** 和 **EU（执行单元）**。段寄存器 CS/DS/SS/ES 和 **IP 都在 BIU**，不是所有偏移寄存器都在 EU——IP 是例外；BX/BP/SI/DI/SP 在 EU。IP 配 CS，SP 配 SS，SS:SP 合起来指向栈顶。

## 一、BIU 里有什么

BIU = Bus Interface Unit：负责对外取指令、读写存储器和 I/O、形成 20 位物理地址。

- 4 个段寄存器：**CS、DS、SS、ES**
- **IP**（指令指针，存下一条指令的偏移地址）
- 20 位地址加法器：物理地址 = 段值×10H + 偏移
- 指令队列：8086 为 **6 字节**，8088 为 4 字节
- 总线控制逻辑

## 二、EU 里有什么

EU = Execution Unit：负责译码、执行指令、做运算。

- ALU（算术逻辑单元）
- AX、BX、CX、DX（4 个通用寄存器）
- SP、BP、SI、DI（指针/变址寄存器）
- 标志寄存器 FR、EU 控制电路

**EU 不直接连外部总线**；需要读写内存或 I/O 时由 BIU 完成。队列空 → EU 等 BIU 取指；队列满 → BIU 等 EU 取走。两者可并行，实现预取指令与执行重叠。

## 三、偏移地址寄存器在哪：IP 是例外

- 一般印象“段地址在 BIU、偏移在 EU”只对 BX/BP/SI/DI/SP 成立；**IP 存偏移地址，却在 BIU 里**，和 CS 一起。
- IP 不能 `MOV IP,xxx` 直接改；普通指令自动递增 IP，JMP/CALL/RET/INT/IRET 等转移指令才会改它。
- 物理地址的加法器也在 BIU。

## 四、段与偏移的配对

| 配对 | 所在位置 | 用途 |
| --- | --- | --- |
| **CS:IP** | 都在 BIU | 下一条要执行指令的地址（取指） |
| **SS:SP** | SS 在 BIU，SP 在 EU | 当前栈顶；PUSH/POP/CALL/RET/INT 自动用 |
| **SS:BP** | SS 在 BIU，BP 在 EU | 栈帧基准，`[BP+位移]` 取参数/局部变量 |
| **DS:BX / DS:SI / DS:DI** | DS 在 BIU，BX/SI/DI 在 EU | 数据寻址（默认 DS） |
| **ES:DI** | ES 在 BIU，DI 在 EU | 串操作目的地址 |

- **SS** 是段寄存器（栈段基址），本身不是指针。
- **SP** 是堆栈指针寄存器（栈顶偏移），在 EU；不能写 `[SP]` 做普通寻址。
- **SS:SP 是“段:偏移”组合**，不是单独寄存器；DOS 加载带 STACK 的堆栈段时自动设置 SS:SP。
- BX、SI、DI 都能做偏移地址：BX 基址、SI/DI 变址，默认配 DS。

## 易错点

- 说“所有偏移地址寄存器都在 EU”——IP 在 BIU。
- 说“SS 是指针寄存器”——SS 是段寄存器，SP 才是指针；SS:SP 是组合。
- 把 8086 指令队列记成 8 字节——8086 是 6 字节，8088 是 4 字节。
- 认为地址加法器在 EU——在 BIU。

## 举一反三

- 8086 取指地址由哪两个寄存器给出？—— CS:IP，均在 BIU。
- 8086 的指令队列多长？8088 呢？—— 6 字节 / 4 字节。
- `PUSH AX` 用到哪对寄存器定位栈顶？—— SS:SP 隐含使用，无需写操作数。
