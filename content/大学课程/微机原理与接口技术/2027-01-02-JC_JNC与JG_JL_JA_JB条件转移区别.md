---
id: k-weiji-20270102-017
title: 8086 条件转移：JC/JNC 与 JG/JL、JA/JB 的区别
type: 知识卡
domain: 大学课程
subject: 微机原理与接口技术
chapter: 第3章 8086 指令系统
tags: [JC, JNC, JG, JL, JA, JB, 条件转移, 有符号比较, 无符号比较]
source: 对话答疑（JC/JNC 是不是比较有符号数、JG/JL 和 JA/JB 用在哪）
date: 2027-01-02
images: []
status: 未掌握
---

> **一句话结论**：`JC/JNC` 本身不是“有符号比较指令”，它们只检查 CF（有进位/借位为 1）。无符号大小用 `JA/JAE/JB/JBE`，有符号大小用 `JG/JGE/JL/JLE`；`CMP A,B` 后 `JC` 等价于无符号的 `JB`，`JNC` 等价于 `JAE`。

## 一、CMP A,B 之后的判断表

`CMP A,B` 做 `A-B`，只置标志、不写回。

| 关系 | 无符号数（看 CF、ZF） | 有符号数（看 SF、OF、ZF） |
| --- | --- | --- |
| A < B | JB（低于）/ JC | JL（小于） |
| A ≥ B | JAE（高于等于）/ JNC | JGE（大于等于） |
| A > B | JA（高于） | JG（大于） |
| A ≤ B | JBE（低于等于） | JLE（小于等于） |
| A = B | JE / JZ | JE / JZ |
| A ≠ B | JNE / JNZ | JNE / JNZ |

## 二、为什么 JC 不用于有符号比较

- `JC` 的判据只有：CF = 1；`JNC` 的判据只有：CF = 0。
- 有符号大小看 SF 和 OF 的组合：
  - `JL`：SF ≠ OF
  - `JGE`：SF = OF
  - `JG`：SF = OF 且 ZF = 0
  - `JLE`：SF ≠ OF 或 ZF = 1
- 所以有符号比较不能只看 CF，要用 `JG/JL` 这一组。

## 三、例子

设 `AL = 7FH`（有符号 +127，无符号 127），`BL = FFH`（有符号 -1，无符号 255）。

执行 `CMP AL,BL`：`7FH - FFH = 80H`，得到 CF=1、OF=1、SF=1、ZF=0。

- `JC` / `JB`：跳转（无符号 127 < 255）
- `JNC` / `JAE`：不跳转
- `JL`：不跳转（SF=OF，不满足 SF≠OF）
- `JG`：跳转（SF=OF 且 ZF=0，有符号 +127 > -1）

## 四、别名关系

- `JC`、`JB`、`JNAE` 是同一条指令的不同名字（机器码相同）。
- `JNC`、`JAE`、`JNB` 也是同一条指令的不同名字。
- 名字 `JC/JNC` 强调“看 CF”，可用于加法、减法、移位/循环移位之后；接在 `CMP/SUB` 后时，表现为无符号的“低于/不低于”。

## 五、易错点

- 看到 `B`（below）就是无符号，看到 `L`（less）就是有符号。
- `JE/JNE` 两边通用，只看 ZF。
- `JC/JNC` 不是有符号比较指令，只是 CF 测试指令。
