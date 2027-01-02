---
id: k-weiji-20270102-025
title: DOS 显示字符用 DL 还是 DX？AX/BX/CX/DX 的字母含义
type: 知识卡
domain: 大学课程
subject: 微机原理与接口技术
chapter: 第5章 汇编语言程序设计
tags: [DX, DL, DOS, INT 21H, AX, BX, CX, 寄存器, Accumulator]
source: 对话答疑（显示字符是不是都显示 DX 里的字符、DX 的 D 和 AX 的 A 是什么英文）
date: 2027-01-02
images: []
status: 未掌握
---

> **一句话结论**：不是所有显示都用 DX。DOS `INT 21H` 的 `AH=02H` 显示的是 **DL**（DX 的低 8 位）中的字符；`AH=09H` 显示字符串时，DX 放的是字符串的偏移地址（DS:DX 指向字符串），不是字符本身。AX/BX/CX/DX 的字母分别来自 Accumulator（累加器）、Base（基址）、Count（计数）、Data（数据）。

## 一、DOS 显示相关功能

| 调用 | 用什么 | 作用 |
| --- | --- | --- |
| `AH=02H; INT 21H` | `DL` = 字符 ASCII | 显示 DL 中的单个字符 |
| `AH=09H; INT 21H` | `DS:DX` = 字符串地址 | 显示以 `$` 结尾的字符串 |
| `AH=06H; DL=0FFH; INT 21H` | `DL=FFH` | 直接控制台检测按键，无键 AL=0 |

例：显示 AL 中的数字字符

```asm
MOV DL, AL
MOV AH, 02H
INT 21H
```

- 单字符显示只看 `DL`，`DH` 不参与。
- `DL`、`DH` 是 `DX` 的低 8 位、高 8 位，不是独立的 16 位寄存器。
- 8086 的 BIOS `INT 10H` 的 `AH=0EH` 显示字符用的是 `AL`，不是 DX；本课程 DOS 程序里单字符显示主要记住 `DL`。

## 二、8086 通用寄存器命名

| 16 位寄存器 | 英文 | 中文 | 常见用途 |
| --- | --- | --- | --- |
| AX | Accumulator | 累加器 | 算术/乘除、DOS 功能号 AH、返回值 AL/AX |
| BX | Base | 基址寄存器 | 查表/偏移地址 `[BX]` |
| CX | Count | 计数寄存器 | 循环计数 LOOP、移位次数 CL |
| DX | Data | 数据寄存器 | I/O 端口地址、16 位乘除高字、DOS 字符串偏移地址 |

每个 16 位寄存器可拆成两个 8 位：

- AX = AH（High 高）+ AL（Low 低）
- BX = BH + BL
- CX = CH + CL
- DX = DH + DL

所以：**D = Data（数据），A = Accumulator（累加器）**。`AX` 的 A 就是累加器，不是“Add”。
