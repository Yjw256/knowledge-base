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