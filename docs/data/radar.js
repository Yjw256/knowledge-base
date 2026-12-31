/* 每日科技风向与电子就业雷达（由 tools/publish-radar.py 自动维护，请勿手改） */
window.KB_RADAR = {
  "updatedAt": "2026-12-31T21:22:18+08:00",
  "days": [
    {
      "date": "2026-12-31",
      "issue": 2,
      "trendTitle": "嵌入式 Linux 驱动/BSP：机器人、智驾的稳健刚需",
      "trendTip": "岗位门槛高、应届入口少，但能把板子从零点亮、把驱动调通的人，在机器人、智驾和车载光通信里都缺。",
      "items": [
        {
          "tag": "就业风向",
          "title": "嵌入式 Linux 驱动/BSP：机器人、智驾都在抢的底层岗",
          "text": "今天换到门槛更高、也更缺人的方向：给 Linux 板子做启动、驱动和板级适配的 BSP 工程师。",
          "points": [
            {
              "k": "① 干什么活",
              "v": "把 U-Boot、Linux 内核、根文件系统和外设驱动在板子上跑通，配合硬件与 FPGA 做 bring-up，能看原理图、用示波器排故障。"
            },
            {
              "k": "② 企业重点",
              "v": "12 月 31 日光驰智联招 Linux BSP/驱动，要求 U-Boot/内核/根文件系统并配合 FPGA 迁 IP 驱动；12 月 26 日小鹏招车载 BSP 专家 35k-50k，要求 Linux/QNX、bring-up 和 PCIe/CAN/SPI/I2C；12 月 29 日长沙蓝思智能机器人招无人车嵌入式全栈 50-80 万/年，也要 BSP、STM32、CAN-FD。"
            },
            {
              "k": "③ 风口判断",
              "v": "机器人和智驾在扩，属上升中的刚需；但上述岗位普遍要 3-10 年经验，应届直接入口少，是“门槛高、替代慢”的赛道（趋势判断，依据上述招聘）。"
            },
            {
              "k": "④ 对你的建议",
              "v": "先补嵌入式 Linux 驱动：用一块 Linux 板把 U-Boot→内核→设备树→根文件系统跑通，再写一个 I2C/SPI 传感器驱动，做成能讲清的项目；考研可关注嵌入式 Linux、机器人控制或车载电子。"
            }
          ],
          "urls": [
            {
              "label": "光驰智联 Linux BSP/驱动岗",
              "url": "https://m.zhipin.com/job_detail/792d834794bc65fa0nN80tm5ElZW.html"
            },
            {
              "label": "小鹏车载 BSP 专家岗",
              "url": "https://www.jrzp.com/job743629718.shtml"
            },
            {
              "label": "蓝思智能机器人嵌入式全栈岗",
              "url": "http://www.quanzhi.com/job/6abc5d57c5a9095338b615e2"
            }
          ]
        },
        {
          "tag": "AI 前沿",
          "title": "阿里发布 Qwen-Audio-4：能边听边说、边聊边办",
          "text": "12 月 30 日阿里发布 Qwen-Audio-4 系列：Live 是全双工实时语音模型（能边听边说、边聊边办），支持用户打断和前后台任务协同；ASR 支持 153 种语言并实时区分说话人；TTS 支持 138 种语言和 24 种方言，官方称语音合成与声音复刻在 Artificial Analysis 榜全球第一。部分后训练在平头哥真武 810 芯片上完成，三款 API 均已上线。你可以拿它做智能座舱、语音机器人或课设里的语音交互，不用自己训模型。",
          "points": [],
          "urls": [
            {
              "label": "阿里云百炼模型更新记录",
              "url": "https://help.aliyun.com/zh/model-studio/newly-released-models"
            },
            {
              "label": "上海证券报报道",
              "url": "http://www.cnstock.com/commonDetail/849657?commTag=true"
            },
            {
              "label": "千问官方微博",
              "url": "https://m.weibo.cn/detail/5382141227836977"
            }
          ]
        },
        {
          "tag": "电子芯片",
          "title": "恩智浦 MCX E32：双核 Cortex-M7 的 5V 工业 MCU",
          "text": "12 月 30 日恩智浦推出 MCX E32 系列 5V MCU：双核 Cortex-M7 160MHz，4MB Flash/512KB SRAM 带 ECC，6 路 CAN FD，支持 TSN 的百兆以太网，集成电源转换与电机控制，-40～135°C、10 年寿命预期，SIL 2 安全认证推进中。配套 FRDM-MCXE32B 开发板，主攻工业自动化、机器人、储能和安全家电。信号是：MCU 正从简单控制转向单芯片整合电机、实时通信和功能安全。",
          "points": [],
          "urls": [
            {
              "label": "EEWorld 报道",
              "url": "https://m.eeworld.com.cn/ic_article/2/743133.html"
            },
            {
              "label": "中电网报道",
              "url": "https://m.eccn.com/consultation/design/2026123012083937.html"
            }
          ]
        },
        {
          "tag": "GitHub 飙升",
          "title": "MinerU：把 PDF/Office 变成大模型能读的 Markdown",
          "text": "今天 GitHub 日榜上的 opendatalab/MinerU 已约 9 万星、单日涨约 970 星。它是 Python 开源文档解析工具，把 PDF、扫描件、Office、WPS、EPUB 等转成 Markdown 或结构化 JSON，能保留表格、公式、图片和页码；4.5 版基础模型约 400MB，本地 CPU 也能跑，复杂版式、歪斜拍照和长文档处理更稳。你那些教材、试卷、讲义 PDF 可以先用它转成 Markdown 再入库，比手抄快得多，也能当课设里的文档预处理模块。",
          "points": [],
          "urls": [
            {
              "label": "MinerU GitHub 仓库",
              "url": "https://github.com/opendatalab/MinerU"
            },
            {
              "label": "GitHub Trending 日榜",
              "url": "https://github.com/trending?since=daily"
            }
          ]
        },
        {
          "tag": "硬核科学",
          "title": "6 纳米磷化铌纳米带：线越细，反而越导电",
          "text": "Nature 11 月 26 日发表了斯坦福团队的磷化铌纳米带研究，12 月 30 日 DeepTech 做了详细解读：他们把磷化铌切成宽约 6 纳米、厚约 1.5 纳米的纳米带，室温电阻率约 18 微欧·厘米，低于同尺寸的铜、钌、钴等传统金属，而且宽度越细电阻率越低；击穿电流密度超过 400 兆安/平方厘米。这对被铜互连限制的先进芯片很有想象空间，但目前还在实验室阶段，导电机理和量产可行性仍待验证。",
          "points": [],
          "urls": [
            {
              "label": "Nature 论文 PDF",
              "url": "https://poplab.stanford.edu/pdfs/Su-NbPnanoribbons-nat26.pdf"
            },
            {
              "label": "论文 DOI",
              "url": "https://doi.org/10.1038/s41586-026-11288-8"
            },
            {
              "label": "DeepTech 解读",
              "url": "https://www.sohu.com/a/1121976735_354973"
            }
          ]
        }
      ],
      "verified": "上述内容来自 12 月 26—31 日 BOSS 直聘、今日招聘和全职招聘网的岗位页面，阿里云百炼与上海证券报，EEWorld/中电网，GitHub 官方 Trending 与 MinerU 仓库，以及 Nature 论文和 DeepTech 报道；链接见各条。",
      "pending": "就业风口判断、企业对 BSP 人才的长期需求属于基于招聘信息的趋势判断；Qwen-Audio-4 的榜单名次和语言数为厂商口径，实际体验待验证；恩智浦 MCX E32 的 SIL 2 认证仍在推进；磷化铌纳米带的导电机理和量产可行性仍待更多研究；MinerU 的解析效果受文档质量影响。"
    },
    {
      "date": "2026-12-30",
      "issue": 1,
      "trendTitle": "FPGA 逻辑与高速接口：门槛较高的稳健刚需、局部上行",
      "trendTip": "AI 硬件加速、车载与国产替代带动 FPGA 岗位，要求扎实 Verilog、仿真时序和高速接口联调；相比纯软件内卷更看硬件功底，适合数模电 + FPGA 背景切入。",
      "items": [
        {
          "tag": "就业风向",
          "title": "FPGA 逻辑设计与高速接口",
          "text": "",
          "points": [
            {
              "k": "干什么活",
              "v": "用 Verilog（硬件描述语言，写的是电路结构而不是按顺序跑的软件指令）写数字逻辑、搭仿真测试平台（给电路喂测试数据看输出对不对的环境）、做时序约束（规定每个信号必须在时钟节拍内传到位），接住摄像头/传感器数据并做缓存和实时处理。"
            },
            {
              "k": "企业重点",
              "v": "12-30 更新的智联招聘里，1～3 年经验 FPGA 图像处理岗自标月薪 1.5～3 万，点名要 MIPI / LVDS（两种高速传图像/传感器的接口标准）与 DDR 缓存经验；中电科普天 2027 校园招聘 FPGA 岗明确要仿真验证、时序分析、LVDS / JESD204B / PCIe / 以太网接口联调（注意社招薪资对应相应经验年限，不等于应届起薪）。"
            },
            {
              "k": "风口判断",
              "v": "趋势判断：门槛较高的稳健刚需、局部上行。岗位总数比纯软件少，但软硬都要懂、学习曲线陡，内卷程度通常低于纯软件（主观趋势判断：AI 写代码冲击纯编码，但调板子、看示波器、查信号完整性问题仍高度依赖人）。"
            },
            {
              "k": "对你的建议",
              "v": "把正在练的 Verilog 滤波/重采样代码补齐「仿真测试激励 + 时序约束 + 上板验证」三步，再做一路串口/以太网把采样数据传回电脑显示波形，就是一个能写进简历和考研复试作品的完整闭环。"
            }
          ],
          "urls": [
            {
              "label": "智联合肥 FPGA 列表（12-30）",
              "url": "https://www.zhaopin.com/zhaopin/c194c5e46766483dbe6a48d62983b8ae/"
            },
            {
              "label": "中电科普天 2027 校招 FPGA 岗",
              "url": "https://www.zhaopin.com/jobdetail/CC000269110J40909436713.htm?preactionid=4cd110c4-a04f-40d8-8686-4b76f3ccf177&refcode=4091"
            },
            {
              "label": "与非网 FPGA 行业分析（12-25）",
              "url": "https://www.eefocus.com/article/2142805.html"
            }
          ]
        },
        {
          "tag": "AI 前沿",
          "title": "蚂蚁开源「边听边说边干活」语音模型 LLaDA3.0-Live",
          "text": "12月29日蚂蚁集团开源中英双语全双工语音模型（全双工：像打电话一样，它说话时也能听你说话、随时被你打断，不像对讲机要等一方说完）LLaDA3.0-Live。采用 MoE（混合专家：模型参数很大但每次只激活一小部分来算，省算力）结构，主干 7.9B 参数、每次激活 1.3B。\n核心亮点：你随口「嗯」一声它不会停嘴；它正查资料时你说「改成查周五的」，它能直接改后台智能体（能自己调用工具干活的 AI 助手）的任务指令。官方自报打断后平均 600ms 停嘴、你说完平均 990ms 接话。\n对你的意义：这类大模型跑在显卡/服务器上，跑不进 STM32/ESP32 单片机；但它指明了嵌入式语音产品的方向——本地单片机管麦克风拾音、降噪和联网，复杂对话交给云端模型。「ESP32 采音 + 调云端语音接口」可以直接拿来做课设。",
          "points": [],
          "urls": [
            {
              "label": "GitHub 开源仓库",
              "url": "https://github.com/inclusionAI/LLaDA3.0-Live"
            },
            {
              "label": "arXiv 技术论文",
              "url": "https://arxiv.org/abs/2612.44721"
            },
            {
              "label": "智东西报道（12-29）",
              "url": "http://news.qq.com/rain/a/20261229A0I62I00?adChannelId=fx"
            }
          ]
        },
        {
          "tag": "电子芯片",
          "title": "摩尔线程发多款国产 GPU，宣布打通国产化全链条",
          "text": "12月29日摩尔线程 MUSA 开发者大会发布旗舰算力卡 MTT S6000、MTT S180 游戏显卡、MTT X500 专业显卡、MUSA 6 软件栈与具身智能平台 MT LambdaX 等十余款新品（GPU：并行计算芯片，也是 AI 训练和推理的主力芯片）。同时宣布全国产化「庐山」工程，称已贯通芯片设计、晶圆制造、封装测试到整机服务器环节，开发者规模突破 100 万。\n为什么值得你留意：国产算力卡出新平台，背后跟着一大批板级硬件、高速 PCB（印刷电路板）、电源供电与散热、高速接口的活——高功耗算力卡怎么稳送电、高速信号怎么不互相干扰，都是数模电与信号完整性（保证信号传过去不变形失真）的看家本领。",
          "points": [],
          "urls": [
            {
              "label": "凤凰网科技快报（12-29）",
              "url": "https://original.ifeng.com/d/20261229/8zFYqL594ye"
            },
            {
              "label": "财联社/科创板日报报道",
              "url": "http://m.toutiao.com/group/7724616390807798335/"
            }
          ]
        },
        {
          "tag": "GitHub 飙升",
          "title": "C 语言周飙升榜精选：ESP32 变射频分析仪 & 本地语音守护进程",
          "text": "① ESPARGOS/esp-sdr（C 语言周飙升榜第 16，截至今晚抓取总星 2254、本周涨 332 星）：利用 ESP32 官方手册没写的调试通路，直接抓出 Wi-Fi/蓝牙射频接收机里的原始 I/Q 数据（同相/正交两路信号，把无线电波拆成两份记录，能完整还原波形与频率），通过 USB/串口传给电脑当 SDR（软件无线电：用软件代替硬件电路做滤波、解调、看频谱）。ESP32-S3 版本还能在片上算 FFT（快速傅里叶变换：把混合信号拆成各频率成分看强弱）。这正好把你复习的高频电子线路（PLL 锁相环、混频、正交采样）串成实物案例！注意它只能接收不能发射，频率主要在 2.4 GHz 附近（部分型号可下探约 1.85 GHz）。\n② Gamer92000/echo-dot-assist（C 语言周飙升榜第 9，总星 4625、本周涨 1641 星）：用小巧的 C 语言守护进程（在设备后台常驻默默跑的程序）替换亚马逊 Echo Dot 音箱的云端服务，把闲置音箱变成本地语音助手，隐私不外传所以爆火。适合学纯 C 写后台服务和音频流协议。防坑提醒：作者自己注明代码是 AI 生成、未经安全审计，安装要解刷机锁、改分区，部分型号还得拆机焊线，搞不好会变砖——只读源码学思路，千万别拿自己的音箱试刷！",
          "points": [],
          "urls": [
            {
              "label": "esp-sdr 仓库",
              "url": "https://github.com/ESPARGOS/esp-sdr"
            },
            {
              "label": "echo-dot-assist 仓库",
              "url": "https://github.com/Gamer92000/echo-dot-assist"
            },
            {
              "label": "GitHub C 语言周飙升榜",
              "url": "https://github.com/trending/c?since=weekly"
            }
          ]
        }
      ],
      "verified": "新闻日期（12-29 蚂蚁开源、12-29 摩尔线程发布会）、GitHub 星数（今晚 22:10 左右 C 语言周榜实时抓取）、招聘岗位职责与月薪区间（企业自标、对应相应经验年限）均来自上方来源链接；仓库代码链接可点开核对。",
      "pending": "风口「稳健刚需、局部上行」属于结合岗位与行业信息的趋势分析判断；社招 1.5～3 万不等于应届起薪；LLaDA3.0-Live 延迟指标为官方自报评测，真实场景体验待第三方验证；摩尔线程新品量产规模仍属发展中消息。本期未查到严格近 48 小时的纯科学硬核新进展，机动科学位留白不凑数。"
    }
  ]
};
