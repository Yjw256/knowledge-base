---
id: k-chusan-20261230-003
title: 角平分线分线段与面积的关系：$\frac{BD}{DC}=\frac{AB}{AC}=\frac{S_{\triangle ABD}}{S_{\triangle ACD}}$
type: 知识卡
domain: 初中数学
subject: 初三数学
chapter: 第2章 角平分线与面积比模型
tags: [角平分线定理, 面积比, 同高模型, 相似比]
source: 个人几何模型笔记整理
date: 2026-12-30
images: []
status: 未掌握
---

> **一句话结论**：在 $\triangle ABC$ 中，若 $AD$ 是内角 $\angle BAC$ 的平分线交 $BC$ 于 $D$，则有一个非常漂亮的三连等式：$\frac{BD}{DC}=\frac{AB}{AC}=\frac{S_{\triangle ABD}}{S_{\triangle ACD}}$。记法口诀：**「底边小段比 = 邻边两腰比 = 左右两块面积比」**，下标跟线段一一对应，绝不交叉写反！

## 原理精讲

### 一、把图形画在脑子里：$D$ 在 $BC$ 上，$AD$ 把大三角形劈成左右两半

在 $\triangle ABC$ 中，$AD$ 平分 $\angle BAC$（即 $\angle BAD = \angle DAC = \frac12\angle BAC$），且 $D$ 落在边 $BC$ 上（因此 $B-D-C$ 三点顺次共线，$BD+DC=BC$）。
这条线把原三角形劈成了**左边一块 $\triangle ABD$**（底是 $BD$，腰是 $AB$）和**右边一块 $\triangle ACD$**（底是 $DC$，腰是 $AC$）——边长、底边、面积三者之间通过 $\frac{BD}{DC}=\frac{AB}{AC}=\frac{S_{\triangle ABD}}{S_{\triangle ACD}}$ 连成了一个整体。

**本卡要求：把「同高面积比 = 底之比」的证明一步一步消元写出，不跳步；再把内角平分线定理本身也证一遍，最后说明外角平分线为什么不能照搬。**

### 二、第 1 步（基本功）：为什么「高相同的两个三角形，面积之比 = 底边之比」？（$S=\frac12 ah$ 消元全过程）

设点 $A$ 到直线 $BC$ 的距离（即高）为 $h$（从 $A$ 向直线 $BC$ 作垂线，垂足为 $H$，则 $AH=h$）。因为 $D$ 在 $BC$ 上，所以 $\triangle ABD$ 以 $BD$ 为底时，对应的高是从 $A$ 到直线 $BD$（即直线 $BC$）的距离，正好也是 $h$；同理 $\triangle ACD$ 以 $DC$ 为底时，高也是**同一个 $h$**！

分别写两个三角形的面积公式（一字不差写全）：
$$S_{\triangle ABD}=\frac{1}{2}\times BD\times h$$
$$S_{\triangle ACD}=\frac{1}{2}\times DC\times h$$

把左边除以左边，右边除以右边（$S_{\triangle ACD}>0$，$h>0$ 可以约分）：
$$\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{\frac{1}{2}\times BD\times h}{\frac{1}{2}\times DC\times h}.$$
分子分母同时约去公因子 $\frac12$，再同时约去公因子 $h$：
$$\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{\cancel{\frac{1}{2}}\times BD\times \cancel{h}}{\cancel{\frac{1}{2}}\times DC\times \cancel{h}}=\frac{BD}{DC}.$$
证毕！**为什么叫「同高模型」？就是因为两个三角形共享同一个顶点 $A$、底边又在同一条直线 $BC$ 上，高 $h$ 被约掉了，面积之比直接退化成了纯粹的底边长度之比**——这把「面积（平方单位）」和「线段长度比」之间架起了一座桥！

### 三、第 2 步：证明内角平分线定理 $\frac{BD}{DC}=\frac{AB}{AC}$（换一组高来用面积比！）

上面用的高是从 $A$ 往 $BC$ 作的高（给面积比带来了底边比 $BD:DC$）。现在**换一种算面积的方法**——以 $AB$ 和 $AC$ 分别作底来算这两块三角形的面积，高就出来了「角平分线性质」！

**辅助线**：过点 $D$ 分别作 $DE \perp AB$ 于点 $E$，作 $DF \perp AC$ 于点 $F$。
1. **用角平分线的性质定理**：因为 $AD$ 平分 $\angle BAC$，点 $D$ 在角平分线上，而「角平分线上的任意一点，到这个角两边的距离相等」！点 $D$ 到 $AB$ 的距离是 $DE$，到 $AC$ 的距离是 $DF$，所以：
   $$DE = DF.$$
2. **换底换高重写两块三角形的面积**：
   - 在 $\triangle ABD$ 里把 $AB$ 看作底，$DE \perp AB$，所以 $DE$ 就是 $AB$ 边上的高：
     $$S_{\triangle ABD}=\frac12\times AB\times DE.$$
   - 在 $\triangle ACD$ 里把 $AC$ 看作底，$DF \perp AC$，所以 $DF$ 就是 $AC$ 边上的高：
     $$S_{\triangle ACD}=\frac12\times AC\times DF.$$
3. **两式相除并约分**：
   $$\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{\frac12\times AB\times DE}{\frac12\times AC\times DF}=\frac{AB}{AC}\times\frac{DE}{DF}.$$
   因为第 1 步已证 $DE=DF$，所以 $\frac{DE}{DF}=1$，代入即得：
   $$\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB}{AC}\times1=\frac{AB}{AC}.$$

**第 3 步：把第 1 步和第 2 步的结果「对接」成三连等式**
由第 1 步得 $\frac{BD}{DC}=\frac{S_{\triangle ABD}}{S_{\triangle ACD}}$；由第 2 步得 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB}{AC}$。
通过中间桥梁 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}$ 相等，传递性直接得：
$$\boxed{\frac{BD}{DC}=\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB}{AC}}.$$
（推导全程只用了初中「三角形面积公式」和「角平分线上的点到两边距离相等」两条课内定理，**没有超纲任何内容**！）

### 四、怎么用这把「比例尺」解题？（正用、逆用与面积占比速算）

**正用 1：已知两边长和底边总长，求底边两段各是多少（不用设未知数硬凑，份数法最快）**
把 $BD$ 看作 $AB$ 对应的「份数」、$DC$ 看作 $AC$ 对应的「份数」：因为 $\frac{BD}{DC}=\frac{AB}{AC}$，设 $AB=m$ 份、$AC=n$ 份，则 $BC = BD+DC$ 对应 $(m+n)$ 份：
$$BD=\frac{AB}{AB+AC}\cdot BC=\frac{m}{m+n}BC,\qquad DC=\frac{AC}{AB+AC}\cdot BC=\frac{n}{m+n}BC.$$
**数值例**：在 $\triangle ABC$ 中，$AB=6, AC=9, BC=10$，$AD$ 平分 $\angle BAC$ 交 $BC$ 于 $D$，求 $BD$ 与 $DC$：
- 份数比 $BD:DC = AB:AC = 6:9 = 2:3$，总共 $2+3=5$ 份对应 $BC=10$，每份长 $10\div5=2$；
- $BD=2\times2=4$，$DC=3\times2=6$。
- 验算：$BD+DC=4+6=10=BC$ ✔；$\frac{BD}{DC}=\frac46=\frac23=\frac69=\frac{AB}{AC}$ ✔！

**正用 2：直接算面积占比（不用求高，比例一步出面积）**
因为 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB}{AC}$，而 $S_{\triangle ABD}+S_{\triangle ACD}=S_{\triangle ABC}$，同份数法直接得：
$$S_{\triangle ABD}=\frac{AB}{AB+AC}\cdot S_{\triangle ABC},\qquad S_{\triangle ACD}=\frac{AC}{AB+AC}\cdot S_{\triangle ABC}.$$
接着上面 $AB=6, AC=9$ 的例，若 $S_{\triangle ABC}=30$，则 $S_{\triangle ABD}=\frac{6}{6+9}\times30=\frac{6}{15}\times30=12$，$S_{\triangle ACD}=30-12=18$（检验 $\frac{12}{18}=\frac23=\frac{AB}{AC}$ ✔）。

**逆用（反推角平分线或判定角平分线）**：反过来，若已知 $D$ 在 $BC$ 上且 $\frac{BD}{DC}=\frac{AB}{AC}$（或面积比满足该式），由比例唯一性可反推出 $AD$ 平分 $\angle BAC$（角平分线定理逆定理）。

### 五、重要警示：外角平分线为什么不能直接套这个三连等式？（防超纲误用）

如果把 **$\angle BAC$ 的外角**（延长 $BA$ 或 $CA$ 形成的角，大小为 $180^\circ-\angle BAC$）作平分线，交直线 $BC$ 于点 $D'$（只要 $AB\ne AC$，外角平分线与直线 $BC$ 的交点 $D'$ 落在 **$BC$ 线段的延长线上、在 $B$ 的外侧或 $C$ 的外侧**，而绝不会落在 $B, C$ 两点之间！）：

1. **为什么不能套 $\frac{S_{\triangle ABD'}}{S_{\triangle ACD'}}=\frac{BD'}{D'C}$ 的内部面积分割结论？**
   因为我们前面推出「$\frac{S_{ABD}}{S_{ACD}}=\frac{BD}{DC}$ 且两者相加等于总面积 $S$」的关键前提是 **$D$ 在线段 $BC$ 内部**，两块三角形是「拼成大三角形」的关系！
   一旦 $D'$ 跑到线段 $BC$ 外面（比如顺序 $D'-B-C$），那么 $\triangle AD'B$ 和 $\triangle AD'C$ **不再是拼成大三角形的两块，而是大三角形套小三角形的包含关系**：$S_{\triangle AD'C}=S_{\triangle AD'B}+S_{\triangle ABC}$！此时底边关系变成了 $D'C = D'B + BC$（加号是包含相加，不是 $D'B + BC = D'B$ 占两份那种分份关系）！如果把长度直接相除套「份数法」，公式就会算出负数长度或大于 $BC$ 的错比例！
2. **数学上正确的外角平分线关系（了解即可，未学有向线段前别跟内角公式混写）**：
   用带绝对值的长度比，外角平分线定理给出的是 $\left|\frac{BD'}{CD'}\right|=\frac{AB}{AC}$（若用坐标有向线段则写 $\frac{\overline{BD'}}{\overline{D'C}}=-\frac{AB}{AC}$，多出的负号正是表示 $D'$ 在线段外部！）。**初中解答题在没学有向线段和塞瓦定理前，不要在几何大题里直接写外角平分线定理证明过程，以免被判超纲或符号错误；记住「内角平分线分线段在内部、正比两腰」就够了，碰到外角平分线优先过 $D'$ 向两边作垂线用距离相等列方程（跟第 2 步证法同理，用 $DE'=DF'$ 列勾股或面积方程最稳，不超纲）！**

## 易错点

- 把比例写成 $\frac{BD}{DC}=\frac{AC}{AB}$（交叉颠倒）：记住 $BD$ 靠近 $AB$ 这一侧，所以 $BD$ 对应的是邻边 $AB$、$DC$ 对应 $AC$，写成 $\frac{BD}{DC}=\frac{AB}{AC}$；做完用「大边对大段」自检（若 $AB>AC$，则靠近 $AB$ 的 $BD$ 应大于 $DC$，不是越长边分到的底越短）！
- 把内角平分线定理当成「$D$ 是 $BC$ 中点（$BD=DC$）」：只有当 $AB=AC$（等腰三角形）时才有 $BD=DC$，一般三角形角平分线不平分底边（中线才平分底边）！
- 把面积比写成 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB^2}{AC^2}$（误套相似三角形面积比等于相似比平方）：$\triangle ABD$ 与 $\triangle ACD$ **不相似**！它们面积比等于底边一次方之比 $\frac{BD}{DC}=\frac{AB}{AC}$，**没有平方**！
- 把外角平分线交点 $D'$ 当成线段 $BC$ 上的内分点套份数公式：外角平分线交点在 $BC$ 延长线上，必须单独画图用距离或方程处理。

## 举一反三

<details>
<summary>第 1 题（点击展开提示与解答）</summary>

**题目**：在 $\triangle ABC$ 中，$AB=5, AC=8, BC=10$，点 $D$ 在边 $BC$ 上且 $AD$ 平分 $\angle BAC$。（1）求 $BD$ 与 $DC$ 的长；（2）若 $S_{\triangle ABC}=52\,\text{cm}^2$，求 $S_{\triangle ABD}$ 与 $S_{\triangle ACD}$；（3）有同学认为「因为 $AD$ 平分 $\angle A$，所以 $S_{\triangle ABD}:S_{\triangle ACD}=AB:AC$ 不用证高，但为什么不是 $1:2$ 就算对？」请你用一句话向他指出面积比既不是固定 $1:1$ 也不是随便比值，并写出严格依据。

**提示与解答**：（1）由角平分线定理及 $BD+DC=BC=10$：
$$BD:DC=AB:AC=5:8.$$
总份数 $5+8=13$ 份对应 $BC=10$，故：
$$BD=\frac{5}{5+8}\times10=\frac{50}{13},\qquad DC=\frac{8}{5+8}\times10=\frac{80}{13}.$$
（验算：$BD+DC=\frac{50+80}{13}=\frac{130}{13}=10=BC$ ✔；$\frac{BD}{DC}=\frac{50/13}{80/13}=\frac{50}{80}=\frac58=\frac{AB}{AC}$ ✔。）

（2）利用已证的三连等式 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{BD}{DC}=\frac{AB}{AC}=\frac{5}{8}$，且 $S_{\triangle ABD}+S_{\triangle ACD}=S_{\triangle ABC}=52\,\text{cm}^2$：
两块面积份数比为 $5:8$（共 $5+8=13$ 份对应总面积 $52$），每份面积 $=52\div13=4\,\text{cm}^2$：
$$S_{\triangle ABD}=5\times4=\mathbf{20\,\text{cm}^2},\qquad S_{\triangle ACD}=8\times4=\mathbf{32\,\text{cm}^2}.$$
（验算：$20+32=52\,\text{cm}^2$ ✔，且 $BD:DC=\frac{50}{13}:\frac{80}{13}=5:8=20:32$ ✔。）

（3）回答该同学：面积比由底边比唯一决定，**既不是 $1:1$（除非两腰相等），也不能随便取值，而是严格等于两邻边之比 $\frac{AB}{AC}$**。严格依据是：$\triangle ABD$ 与 $\triangle ACD$ 底边 $BD, DC$ 共线且共享从 $A$ 作出的高 $h$，由面积公式 $S_{\triangle ABD}=\frac12 BD\cdot h$、$S_{\triangle ACD}=\frac12 DC\cdot h$ 相除约去 $\frac12$ 和 $h$ 得面积比等于底边比 $\frac{BD}{DC}$，再由内角平分线定理 $\frac{BD}{DC}=\frac{AB}{AC}$，两步串联即得 $\frac{S_{\triangle ABD}}{S_{\triangle ACD}}=\frac{AB}{AC}$。

</details>
