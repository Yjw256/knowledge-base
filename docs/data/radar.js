/* 每日科技风向与电子就业雷达（由 tools/publish-radar.py 自动维护，请勿手改） */
window.KB_RADAR = {
  "updatedAt": "2027-01-02T21:21:01+08:00",
  "days": [
    {
      "date": "2027-01-02",
      "issue": 4,
      "trendTitle": "AI 服务器与算力硬件：上升风口，高薪但门槛高",
      "trendTip": "AI 算力紧张、国产芯片替代和推理降本一起把 AI Infra 推成热岗；你学电子信息有硬件入口，但要补 Linux、PCIe 和系统调试项目经验。",
      "items": [
        {
          "tag": "就业风向",
          "title": "AI 服务器与算力硬件：高薪热招，但拼硬件+系统复合功底",
          "text": "AI Infra（Artificial Intelligence Infrastructure，人工智能基础设施，就是让大模型训练和推理跑得稳、跑得省的软硬件系统）正变成高薪热岗，但不是纯写代码，适合电子信息背景从硬件和系统层切入。",
          "points": [
            {
              "k": "① 干什么活",
              "v": "做 AI（Artificial Intelligence，人工智能）服务器和加速卡的单板硬件，包括电源、PCIe（Peripheral Component Interconnect Express，高速扩展总线，主板接显卡、网卡、固态硬盘的通道）高速接口和散热，也要做集群部署与推理性能调优，核心技能是数模电、信号完整性、Linux（一种开源操作系统，服务器和嵌入式设备常用）、C/C++ 和 PCIe/以太网协议。"
            },
            {
              "k": "② 企业重点",
              "v": "36 氪 12 月 11 日引用脉脉报告称，2026 年 1—4 月高性能计算 Infra 岗位同比增 1064.44%、平均月薪 73,702 元；华鲲振宇 2027 届硬件开发岗明确要电源、CPU（Central Processing Unit，中央处理器）、内存、PCIe、FPGA（Field-Programmable Gate Array，现场可编程门阵列，可反复编程的数字芯片）和 Verilog（硬件描述语言，用代码描述数字电路）能力。"
            },
            {
              "k": "③ 风口判断",
              "v": "属于上升风口，依据是 AI 算力扩张和国产算力替代——财联社 12 月 31 日报道多家算力企业称国产 GPU（Graphics Processing Unit，图形处理器，这里指 AI 加速卡）商业化已从“交付一颗芯片”转向“交付整套可用算力系统”，但岗位更看重项目经验，门槛高、不是躺赢。"
            },
            {
              "k": "④ 对你的建议",
              "v": "考研主线别丢；本科阶段先把数模电、微机接口和 Verilog/FPGA 打牢，再补 Linux、PCIe/以太网基础，做个小项目（比如 FPGA 高速数据采集或 STM32 加 Linux 的板级监测），复试和简历都能用。"
            }
          ],
          "urls": [
            {
              "label": "36氪·AI Infra 招聘报道",
              "url": "https://www.36kr.com/p/4107566854227463"
            },
            {
              "label": "科创板日报·国产算力报道",
              "url": "http://m.toutiao.com/group/7725371840859734582/"
            },
            {
              "label": "华鲲振宇 2027 届校招 JD",
              "url": "https://job.lzu.edu.cn/html/22/article/2026/94033.html"
            }
          ]
        },
        {
          "tag": "AI 前沿",
          "title": "Arcee AI 开源 426B 模型 Neo-Flash-Base：层数重复跑，把深度“叠”上去",
          "text": "1 月 1 日，Arcee AI 在 Hugging Face（开源模型社区）放出 Neo-Flash-Base 和 Neo-Lite-Base 两个基座模型。Neo-Flash-Base 总参数 426B（4260 亿），用稀疏 MoE（Mixture of Experts，混合专家模型：每次只让一部分“专家”干活，省算力），每词元单次前向激活 7.04B（70.4 亿）参数；中间 24 层重复跑 3 遍，把 48 层变成等效 96 层，支持 52 万词元的长上下文。它是没做指令微调（还没训练成聊天助手）的基座模型、原始权重约 852GB，官方用 4 张 GB300 显卡测试，个人电脑跑不动；值得学的是“重复用层换深度”的省参数思路。",
          "points": [],
          "urls": [
            {
              "label": "Hugging Face 官方模型卡",
              "url": "https://huggingface.co/arcee-ai/Neo-Flash-Base"
            }
          ]
        },
        {
          "tag": "电子芯片",
          "title": "SK 海力士提前量产 8 层 HBM4E：AI 内存仍是硬约束",
          "text": "12 月 27 日，SK 海力士宣布完成第七代 HBM4E（High Bandwidth Memory 4E，高带宽内存，给 AI 加速卡高速喂数据的内存）开发，并提前量产 8 层 32GB 版本：8 颗 32Gb 颗粒垂直堆叠，单引脚速率超过 16Gbps（Gigabits per second，每秒 160 亿比特），能效比上一代 HBM4 提升 20% 以上。注意“量产”目前主要是把量产级产品交给全球客户做验证，不等于已经装进服务器，真正大规模放量要看 2027 年 AI 加速器的上市节奏。它再次提醒：HBM 和先进封装仍是 AI 算力的紧约束，存储/封装方向值得电子专业关注。",
          "points": [],
          "urls": [
            {
              "label": "SK hynix 官方新闻室",
              "url": "https://news.skhynix.com/en/mass-production-hbm4e/"
            },
            {
              "label": "The Elec 分析报道",
              "url": "https://www.thelec.net/news/articleView.html?idxno=16786"
            }
          ]
        },
        {
          "tag": "GitHub 飙升",
          "title": "llmfit：一条命令查清你的电脑能跑哪些大模型",
          "text": "今天 GitHub 今日热榜（Trending）上的 AlexsJones/llmfit 约 4.27 万星、单日涨 385 星，主打“一条命令查清你的电脑能跑哪些大模型（LLM，Large Language Model，能聊天写代码的 AI 模型）”。它会识别处理器、内存和显卡显存（NVIDIA、Apple Silicon、AMD、Intel 都支持），按 GGUF、AWQ 等压缩格式估算内存占用和每秒词元数，推荐能跑顺的模型；带命令行、网页界面和接口，Windows/Linux/macOS 通用。你可以先估算再决定下不下几十 GB 的模型，也能读它的硬件检测代码，给嵌入式 AI 部署项目做参考。",
          "points": [],
          "urls": [
            {
              "label": "GitHub 仓库",
              "url": "https://github.com/AlexsJones/llmfit"
            },
            {
              "label": "GitHub Trending 今日榜",
              "url": "https://github.com/trending?since=daily"
            }
          ]
        },
        {
          "tag": "硬核科学",
          "title": "仿生触觉传感器：5 组数据把定位误差压到 0.63 毫米",
          "text": "1 月 1 日《Science Advances》刊登一项仿生触觉传感器研究：受蜘蛛用稀疏感受器感知整张网启发，用激光诱导石墨烯在一块弹性薄膜两面分别做压阻层（测接触位置）和摩擦电层（识别拍、滑、按等手势），再用“物理先验+双分支神经网络（一种从数据里学规律的算法）”解码。在 1963 平方毫米面积上只用 5 组数据，平均定位误差就压到 0.63 毫米，10 组降到 0.44 毫米，8 种手势识别准确率 98.79%，已贴到人形机器人脸和躯干做交互。值得电子信息同学看的是：材料、模拟电路、信号处理和端侧 AI 一起做，比单纯堆传感器阵列更省线、更省算力。",
          "points": [],
          "urls": [
            {
              "label": "Science Advances 论文",
              "url": "https://www.science.org/doi/10.1126/sciadv.aek7884"
            }
          ]
        }
      ],
      "verified": "上述 5 条分别来自 36氪、科创板日报和高校就业网公开 JD、Hugging Face 官方模型卡、SK 海力士官方新闻室和 The Elec、GitHub 官方热榜和仓库 README、Science Advances 论文页，日期、数字和型号均按上述页面原文；链接见各条下方。",
      "pending": "就业风口判断和高薪是否持续属于趋势分析；Neo-Flash-Base 仍是基座模型，实际对话和微调表现待后续评测；HBM4E 当前处于客户验证阶段，真正放量取决于 2027 年 AI 加速器上市；llmfit 的跑分是估算而非你机器实测；仿生触觉传感器是论文样机成果，距离大规模商用仍需观察。"
    },
    {
      "date": "2027-01-01",
      "issue": 3,
      "trendTitle": "STM32 与物联网：入口多、稳刚需，往上走靠 RTOS 和电机控制",
      "trendTip": "应届 5k-7k 的入口岗仍在招，但 12k 以上普遍要求 FreeRTOS、CAN/485 和伺服电机调试。",
      "items": [
        {
          "tag": "就业风向",
          "title": "单片机/STM32 与物联网：入口最多，往上走靠 RTOS 和电机控制",
          "text": "今天换到入口最多的方向：单片机/STM32 与物联网。岗位多、门槛相对低，但薪资分层很明显。",
          "points": [
            {
              "k": "① 干什么活",
              "v": "用 C 语言在 STM32/51 上写裸机或 RTOS（实时操作系统）程序，配置串口、I2C、SPI、ADC、PWM，调传感器、电机和通信模块，配合硬件做整机联调与量产。"
            },
            {
              "k": "② 企业重点",
              "v": "1 月 1 日宁波弋山微电子招嵌入式单片机工程师 12k-20k，优秀应届 5k-7k，明确优先 FreeRTOS/RT-Thread 和蓝牙/WiFi/485/CAN/LoRa；12 月 31 日武汉博格纳招高级嵌入式，要求 STM32F743+FreeRTOS 做伺服电机、CAN（车载、工业常用总线）和汽车控制算法；1 月 1 日长征医疗 2027 届校招也要 MCU（单片机）固件、QT 上位机和医疗设备测控。"
            },
            {
              "k": "③ 风口判断",
              "v": "稳定刚需，不是最热的风口；入口岗位多，但 5k-7k 的应届价也说明竞争激烈，能独立做 RTOS 多任务、电机闭环和 CAN/485 通信的人才会明显溢价（趋势判断，依据上述岗位）。"
            },
            {
              "k": "④ 对你的建议",
              "v": "你已有嵌入式和 FPGA 基础，下一步别只停在裸机点灯：用 STM32F4/F7 做一块板，跑 FreeRTOS 多任务 + 串口/CAN 通信 + 一个无刷/步进电机闭环，再把参数和波形对上示波器；考研可看嵌入式系统、机器人控制或测控方向。"
            }
          ],
          "urls": [
            {
              "label": "余姚英才网·弋山微电子",
              "url": "https://hr.eyuyao.com/position/406283.html"
            },
            {
              "label": "BOSS 直聘·武汉博格纳",
              "url": "https://m.zhipin.com/job_detail/0662093612e569411Hx929q6FlFS.html"
            },
            {
              "label": "BOSS 直聘·长征医疗",
              "url": "https://m.zhipin.com/job_detail/d06938383bfabb480nN_3Nq1E1tX.html"
            }
          ]
        },
        {
          "tag": "AI 前沿",
          "title": "Grok 5 Beta：1.8 万亿参数，TeslaBench 考的就是嵌入式软件",
          "text": "12 月 31 日马斯克旗下 SpaceX Super Intelligence（原 xAI）开放 Grok 5 Beta：1.8 万亿参数、100 万亿 token（模型处理文本的小单位）训练、22 万块英伟达 GPU 训 11 天，采用循环 Transformer（同一组层反复跑，用更少参数换更深推理）。最值得你关注的是 TeslaBench：用它做特斯拉汽车和 Optimus 机器人嵌入式软件的真实工程题，官方称得分 85.3%，超过 Claude Opus 5.6 的 82.7%。目前仅 Ultra 订阅用户和申请者可用，跑分是厂商自测、未经独立验证；这说明 AI 已经能啃嵌入式代码，但基础不牢也判断不了它写得对不对。",
          "points": [],
          "urls": [
            {
              "label": "SiliconANGLE",
              "url": "https://siliconangle.com/2026/12/31/spacexsi-opens-grok-5-beta-claiming-top-results-on-spacex-and-tesla-engineering-tests/"
            },
            {
              "label": "腾讯新闻",
              "url": "https://news.qq.com/rain/a/20270101A0D8ML00"
            }
          ]
        },
        {
          "tag": "电子芯片",
          "title": "芯动科技 DRAM-on-Logic：把内存叠在逻辑芯片上，标称 32TB/s",
          "text": "芯动科技在台积电 OIP 慕尼黑研讨会上展示了一款 DRAM-on-Logic（把 DRAM 内存裸片直接堆在逻辑芯片上方）处理器：标称内存带宽 32TB/s，约等于 16 组 8GT/s 的 HBM4（第四代高带宽内存，AI 芯片常用堆叠内存）堆栈。它用混合键合让内存和计算芯片垂直互连，比传统 HBM 走硅中介层更短、更省电；公司称是实际产品而非样品，但客户、用途和内存容量都没公开。Tom's Hardware 提醒 32TB/s 可能是笔误，且混合键合良率、裸片测试和散热都是量产难题；这条更适合当作先进封装趋势看，别把 32TB/s 当成已独立验证的事实。你学 FPGA/SoC 时可以顺带了解 3D 封装和 Chiplet（把大芯片拆成小芯粒再封装）。",
          "points": [],
          "urls": [
            {
              "label": "Tom's Hardware",
              "url": "https://www.tomshardware.com/pc-components/dram/chinas-innosilicon-demos-shipping-dram-on-logic-chip-with-32-tb-s-of-bandwidth-matches-16-stacks-of-hbm4-mystery-client-and-application-kept-under-wraps"
            },
            {
              "label": "新浪财经",
              "url": "http://finance.sina.cn/tech/2026-12-31/detail-inkfyxmq0962419.d.html"
            }
          ]
        },
        {
          "tag": "GitHub 飙升",
          "title": "nv-uefi-unlocker：在 UEFI 阶段给 NVIDIA 显卡“开核”",
          "text": "今天 Rust 日榜第一的 physicsdolphin/nv-uefi-unlocker 约 8.6k 星、单日涨约 1,570 星。它是 Rust 写的 UEFI（主板启动固件环境）预驱动：在 Windows/Linux 驱动加载前，解开 RTX 20/30/40 和 GTX 16 系显卡被屏蔽的 SM/TPC（GPU 里的计算单元）与半速 Tensor 路径；12 月 31 日刚把一张 TU106 版 GTX 1650 从 14 SM 开到 36 SM，CUDA 核心 +157%，相当于“GTX 变 RTX”。不用刷 VBIOS（显卡固件），断电就复原，但仍有风险，别在主力的显卡上试。对你来说，它的 UEFI 启动流程、PCIe 配置空间、固件校验和 Rust 底层代码很值得读，能帮你理解“芯片出厂不是最终状态”；不建议当主课设或简历项目。",
          "points": [],
          "urls": [
            {
              "label": "GitHub 仓库",
              "url": "https://github.com/physicsdolphin/nv-uefi-unlocker"
            },
            {
              "label": "GitHub Trending",
              "url": "https://github.com/trending?since=daily"
            }
          ]
        },
        {
          "tag": "硬核科学",
          "title": "32 电极柔性神经袖套：读出膀胱信号并闭环触发排尿",
          "text": "剑桥大学和休斯敦卫理公会团队在《Science》发表一种柔性神经“袖套”：32 个微型电极包住阴部神经，不用开脑就能区分膀胱、直肠和皮肤信号，还能判断信号是传向大脑还是来自大脑。在大鼠脊髓损伤模型里，它检测到“膀胱已满”就由控制器触发排尿，并在猪身上做了放大验证。对电子专业最有意思的是它的工程链路：柔性电极 + 多通道低噪声模拟前端 + 神经信号分类 + 闭环控制，和可穿戴/脑机接口项目高度相通；但目前只是动物实验，人体前还要过安全测试和大规模临床试验。",
          "points": [],
          "urls": [
            {
              "label": "Science 论文",
              "url": "https://www.science.org/doi/abs/10.1126/science.aee0655"
            },
            {
              "label": "剑桥大学",
              "url": "https://www.cam.ac.uk/research/news/nerve-implant-restores-bladder-and-bowel-control-in-animals-with-spinal-injury"
            },
            {
              "label": "新华网",
              "url": "http://www.xinhuanet.com/tech/20261231/5320cd7e2a974ed29bc9beacb473a39a/c.html"
            }
          ]
        }
      ],
      "verified": "上述 5 条分别来自 2026-12-31 至 2027-01-01 的余姚英才网、BOSS 直聘、SiliconANGLE、腾讯新闻、Tom's Hardware、新浪财经、GitHub 官方 Trending、Science 论文和剑桥大学/新华网报道，链接见各条来源。",
      "pending": "就业风口判断、Grok 5 的厂商自测跑分、芯动 32TB/s 标称值、显卡解锁的稳定性与风险、神经袖套的人体适用性均需独立验证或临床实验，部分消息尚未完全落地。"
    },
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
