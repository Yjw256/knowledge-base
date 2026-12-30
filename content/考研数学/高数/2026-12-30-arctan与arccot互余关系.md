---
id: k-gaoshu-20261230-001
title: arctan x 与 arccot x 的互余关系（不是直接互换）
type: 知识卡
domain: 考研数学
subject: 高等数学
chapter: 第一章 函数 极限 连续
tags: [反三角函数, 互余关系, arctan, arccot, 分支]
source: 对话提问（87-3 追问）
date: 2026-12-30
images: []
status: 未掌握
---

## 结论

$\arctan x$ 和 $\operatorname{arccot}x$ **不能直接互换**；真正的关系是“互余”：

$$\operatorname{arccot}x=\frac{\pi}{2}-\arctan x\qquad(\text{对任意 }x\text{ 都成立})$$

而 $\operatorname{arccot}x=\arctan\dfrac1x$ 只在 **$x>0$** 时成立；$x<0$ 时要加 $\pi$：

$$\operatorname{arccot}x=\begin{cases}\arctan\dfrac1x, & x>0,\\[4pt] \arctan\dfrac1x+\pi, & x<0.\end{cases}$$

## 为什么是“互余”

先看定义（国内考研教材约定）：

- $\arctan x$：满足 $\tan\theta=x$ 且 $\theta\in\left(-\frac\pi2,\frac\pi2\right)$ 的那个角；
- $\operatorname{arccot}x$：满足 $\cot\theta=x$ 且 $\theta\in(0,\pi)$ 的那个角。

**用直角三角形理解（设 $x>0$）**：画一个直角三角形，两条直角边是 $1$ 和 $x$，斜边是 $\sqrt{1+x^2}$。

- 对边为 $x$ 的锐角，记作 $\alpha$：$\tan\alpha=x$，所以 $\alpha=\arctan x$；
- 另一个锐角是它的余角 $\beta=\frac\pi2-\alpha$，对这个角来说 $\cot\beta=\frac{\text{邻边}}{\text{对边}}=x$，所以 $\beta=\operatorname{arccot}x$；
- 同时 $\tan\beta=\frac1x$，所以 $\beta=\arctan\frac1x$。

于是当 $x>0$ 时：

$$\operatorname{arccot}x=\beta=\frac\pi2-\arctan x=\arctan\frac1x.$$

也就是说：$\arctan x$ 和 $\operatorname{arccot}x$ 是同一个直角三角形里的两个锐角，加起来正好 $90^\circ$。

**为什么 $x<0$ 不能写 $\operatorname{arccot}x=\arctan\frac1x$**：拿 $x=-1$ 试：

$$\operatorname{arccot}(-1)=\frac{3\pi}{4}\quad(\text{在 }(0,\pi)\text{ 内}),\qquad \arctan\frac1{-1}=-\frac\pi4.$$

两者差了 $\pi$。因为 $x<0$ 时 $\operatorname{arccot}x$ 是钝角（在 $(\frac\pi2,\pi)$ 内），而 $\arctan\frac1x$ 是负锐角，不可能相等。正确的是 $\operatorname{arccot}x=\arctan\frac1x+\pi$。

## 导数与易错点

$$(\arctan x)'=\frac1{1+x^2},\qquad (\operatorname{arccot}x)'=-\frac1{1+x^2}.$$

- 两者不是同一个函数，一正一负，不是“互换”关系
- 忽略 $x<0$ 的分支，直接写 $\operatorname{arccot}x=\arctan\frac1x$ 会差 $\pi$
- 求极限时先看 $x$ 的符号：$x\to+\infty$ 时 $\operatorname{arccot}x=\arctan\frac1x\to0^+$；$x\to-\infty$ 时 $\operatorname{arccot}x\to\pi$

## 举一反三

### 变式 1：判断正负

当 $x\to-\infty$ 时，$\operatorname{arccot}x$ 趋于多少？

<details><summary>提示与答案</summary>

提示：$x<0$ 时 $\operatorname{arccot}x\in(\frac\pi2,\pi)$，且 $\operatorname{arccot}x=\arctan\frac1x+\pi$；$\frac1x\to0^-$，$\arctan\frac1x\to0^-$。

答案：$\pi$。

</details>

### 变式 2：求极限

求 $\displaystyle\lim_{x\to+\infty}\frac{\operatorname{arccot}x}{\frac1x}$。

<details><summary>提示与答案</summary>

提示：$x>0$ 时 $\operatorname{arccot}x=\arctan\frac1x\sim\frac1x$。

答案：$1$。

</details>

### 变式 3：恒等式判断

判断：$\arctan x+\operatorname{arccot}x=\frac\pi2$ 对任意实数 $x$ 都成立吗？

<details><summary>提示与答案</summary>

提示：这正是互余关系，由定义可直接验证；它与 $\operatorname{arccot}x=\arctan\frac1x$ 不同，后者有正负分支限制。

答案：成立。

</details>

---

<!-- merge-batch2-10 -->

## 补充与易错再梳理（对话追问整理）

### 补充：特殊角数值速查表与「互余」三步验算

下表每一行都满足 $\arctan x+\operatorname{arccot}x=\frac{\pi}{2}$，建议先背 $\arctan$ 一列，再用 $\frac\pi2$ 减去它推出 $\operatorname{arccot}x$ 一列：

| $x$ | $\arctan x$（弧度） | $\operatorname{arccot} x=\frac\pi2-\arctan x$（弧度） | 对应角度 |
| --- | --- | --- | --- |
| $0$ | $0$ | $\frac{\pi}{2}$ | $0^\circ$ 与 $90^\circ$ |
| $\dfrac{\sqrt{3}}{3}$（即 $\frac1{\sqrt3}$） | $\dfrac{\pi}{6}$ | $\dfrac{\pi}{3}$ | $30^\circ$ 与 $60^\circ$ |
| $1$ | $\dfrac{\pi}{4}$ | $\dfrac{\pi}{4}$ | $45^\circ$ 与 $45^\circ$（关于 $x=1$ 对称） |
| $\sqrt{3}$ | $\dfrac{\pi}{3}$ | $\dfrac{\pi}{6}$ | $60^\circ$ 与 $30^\circ$ |
| $-1$ | $-\dfrac{\pi}{4}$ | $\dfrac{3\pi}{4}$ | $-45^\circ$ 与 $135^\circ$ |
| $-\sqrt{3}$ | $-\dfrac{\pi}{3}$ | $\dfrac{5\pi}{6}$ | $-60^\circ$ 与 $150^\circ$ |

**注意负 $x$ 时 $\operatorname{arccot}x$ 的验算（最容易算错的地方）**：
- 若课本采用 $\operatorname{arccot}x\in(0,\pi)$ 的主值定义（考研与绝大多数高数教材口径），$\operatorname{arccot}(-1)$ 应为钝角 $\frac{3\pi}{4}$，验算：$\arctan(-1)+\operatorname{arccot}(-1)=-\frac\pi4+\frac{3\pi}4=\frac\pi2$ 成立！
- 若误把 $\operatorname{arccot}(-1)$ 写成 $-\frac\pi4$，两者相加变成 $-\frac\pi2$，立刻暴露 $\operatorname{arccot}$ 值域应取 $(0,\pi)$ 而不是 $\left(-\frac\pi2,\frac\pi2\right)$。

<details><summary>变式自测 1：求 $\arctan\sqrt{3}+\arctan\frac{\sqrt{3}}{3}$ 并推广结论</summary>

**解**：$\arctan\sqrt3=\frac\pi3$，$\arctan\frac{\sqrt3}{3}=\frac\pi6$，和为 $\frac\pi2$。
一般地，当 $x>0$ 时，因为 $\tan\left(\frac\pi2-\arctan x\right)=\cot(\arctan x)=\frac1x>0$，而 $\frac\pi2-\arctan x\in\left(0,\frac\pi2\right)$，恰好是 $\arctan\frac1x$ 的主值，故 **$\arctan x+\arctan\frac1x=\frac\pi2\ (x>0)$**。

</details>

<details><summary>变式自测 2：$x<0$ 时 $\arctan x+\arctan\frac1x$ 等于多少？</summary>

**解**：当 $x<0$ 时 $\arctan x\in\left(-\frac\pi2,0\right)$，而 $\frac\pi2-\arctan x\in\left(\frac\pi2,\pi\right)$ 超出 $\arctan$ 值域上界 $\frac\pi2$，此时 $\frac\pi2-\arctan x$ 等于 $\pi+\arctan\frac1x$（因为 $\tan(\pi+\theta)=\tan\theta$ 且 $\pi+\arctan\frac1x\in\left(\frac\pi2,\pi\right)$ 的另一半支）。所以 **$x<0$ 时 $\arctan x+\arctan\frac1x=-\frac\pi2$**。例如 $x=-1$ 时两数各为 $-\frac\pi4$，和为 $-\frac\pi2$。

</details>
