# GPU 切分、共享与池化：资料调研与教程框架

完整成文见[《从 CUDA 上下文到 GPU 资源池》](README.md)，附五幅手绘示意图与教学示例。本文保留调研阶段的资料地图和写作框架。

> 检索截止：2026-11-18。重点采用 2024—2026 年论文、当前官方文档、项目维护者文章和发行记录。本文是写作提纲与资料地图，尚未进行实机性能验证。
>
> 范围：以 NVIDIA GPU、CUDA 和 Kubernetes 为主。AMD、其他 AI 加速器的切分机制需要分别查证，不能直接套用 CUDA 结论。文中的章节组织、实验设计和选型建议是基于所列来源的综合判断。

## 1. 建议的题目与核心问题

建议题目：**《从 CUDA 上下文到 GPU 资源池：理解 GPU 切分、共享与池化》**。

全文围绕一个问题展开：**怎样把一块或一组 GPU 中闲置的资源分配给更多任务，同时控制显存占用、性能干扰和故障影响？**

不建议把“GPU 卡为什么不支持池化和共享”作为既定结论。GPU 已支持多进程访问、时间复用、MPS、MIG 和 vGPU 等机制；难点在于不同方案提供的资源粒度、隔离能力和跨节点语义不同。基础机制可对照 [MPS 架构][S04]、[MIG 概述][S11] 和 [NVIDIA vGPU][S16]。

更准确的三个问题是：

1. 为什么“多个进程都能使用 GPU”，还不等于“可以按租户配额稳定共享 GPU”？
2. 为什么“集群统一管理很多 GPU”，还不等于“应用可以透明地使用远程 GPU”？
3. 为什么“多卡之间可以通信”，还不等于“显存自动合并成一块本地显存”？

### 1.1 先统一术语

| 概念 | 本教程采用的含义 | 需要避免的混淆 |
| --- | --- | --- |
| 切分 / Partitioning | 把计算、显存等资源划成可分配的份额；可能是软件配额，也可能是硬件分区 | 声明 25% 配额不必然意味着独占 25% 物理 SM |
| 共享 / Sharing | 多个工作负载使用同一物理 GPU，可按时间交替，也可同时执行 | 能运行多个进程不代表具有带宽、延迟或故障隔离 |
| 虚拟化 / Virtualization | 对应用或 VM 暴露逻辑 GPU 视图 | HAMi 的软件 vGPU、NVIDIA vGPU、MIG 不是同一种实现 |
| 调度池化 | 统一发现、分配、回收集群中的 GPU 或 GPU 份额 | Pod 通常仍运行在 GPU 所在节点 |
| 服务池化 | 多个模型或请求共享一组推理 Worker，由服务系统路由和调度 | 这是请求或模型层抽象，不必暴露远程 CUDA 设备 |
| 远程 GPU / Disaggregation | 应用 CPU 进程和实际执行 CUDA 的 GPU 位于不同机器 | 需要远程调用、状态管理、数据传输和兼容性支持 |
| 显存超分 / Overcommit | 承诺的逻辑容量超过某种实际可用容量，需要另行说明兑现方式 | 超售配额、UVM 换页、CPU offload 和远程显存不是同一种机制 |

这个分类用于组织教程，并不是互斥的产品分类。一个系统可以同时采用 MIG、进程共享、集群调度和远程访问。参考 [GPU Operator][S15]、[HAMi][C02]、[Prism][P06] 和 [Aegaeon][P05]。

## 2. 写作前必须纳入的近期变化

| 变化 | 已核实的版本或日期 | 对教程的影响 |
| --- | --- | --- |
| Green Contexts | Driver API 自 CUDA 12.4 提供；CUDA 13.1 加入 Runtime API；NVIDIA 2026-10-06 发布专题文章 | 除 MPS、MIG 外，应加入应用内 SM / 工作队列资源划分这一条路线。[文档][S06]、[文章][S07] |
| MPS 静态 SM 分区 | CUDA 13.1 起提供；支持 Ampere 及更新架构，仍需核实具体平台 | 不能再写成“MPS 永远无法固定划分 SM”。动态 active-thread 限制与静态分区应分开讲。[版本说明][S06]、[r595 文档][S05] |
| MPS v3 | r620 文档更新于 2026-11-11，属于显式选择的新接口 | 可补充 namespace、静态分区管理、加权时间复用等新能力；不能默认读者已有相应环境。[官方入口][S08] |
| 原生设备显存配额继续演进 | r620 的 MPS v3 显存分区文档要求 CUDA 13.4+、Linux cgroup v2，且不支持 MIG；有 dmem 与 misc 两种后端 | “GPU 完全没有类似 cgroup 的显存控制”已不适合无版本限定地使用。作为近期进展单列，并保留 UVM 等限制。[显存分区][S09] |
| MPS 部分故障隔离 | 当前官方文档说明 r610 起静态 SM 分区可隔离部分 SM 触发的故障 | 不应把旧版 MPS 的故障结论扩展到全部版本，也不能把部分隔离写成 MIG 级全面隔离。[说明][S10] |
| MIG 支持范围扩大 | 2026-11-04 更新的支持表包含 A100、A30、Hopper、多种 Blackwell 产品和部分 RTX PRO SKU | 不应写成“只有 A100/H100 支持”或“所有 MIG GPU 都能切 7 份”；以 SKU 和 profile 为准。[支持表][S13] |
| Kubernetes DRA | 核心 DRA 在 v1.34 GA；Consumable Capacity 在 v1.36 为 Beta；v1.37 增加 fractional capacity range 的 Beta 能力 | 传统 Device Plugin 的整数设备模型需要讲，但不能把它写成 Kubernetes 的永久能力上限。[GA][S23]、[当前特性][S18]、[v1.37][S19] |
| DRA 实现的成熟度有差异 | GPU Operator 当前文档介绍 NVIDIA DRA Driver v0.5.1，其中 ConsumableShares、MPSSupport、DynamicMIG 等仍有 Alpha gate | Kubernetes API 成熟度、厂商驱动成熟度、实际隔离能力必须分别标注。[厂商实现][S20] |
| HAMi 已延伸到远程 GPU | v2.11.0 发行记录包含 Lupine 远程 CUDA；2026-11-12 发布实践文章 | HAMi-core 本地拦截与 HAMi 的远程模式应分别介绍。当前远程模式会预留整个 GPU Server，较小显存配额不会释放剩余服务器容量给另一工作负载。[发行记录][C04]、[当前限制][C05] |

版本表描述的是检索时公开文档中的能力，不代表所有现有驱动、GPU Operator、HAMi 或云服务环境都已具备这些能力。成文时应给实验固定 GPU SKU、驱动、CUDA、插件和框架版本。

## 3. 知识脉络

建议按下面的顺序推进：

1. **业务动机**：整卡分配为什么产生浪费？浪费发生在算力、显存、时间还是节点拓扑上？
2. **硬件资源**：GPU 不是一个单一的“算力百分比”，而是多种资源的组合。
3. **执行模型**：一个 CPU 进程怎样通过 CUDA Context、Stream 和 Kernel 使用这些资源？
4. **共享难点**：访问权限、配额、并发、性能隔离、故障隔离是不同问题。
5. **单卡机制**：时间复用、MPS、Green Contexts、MIG、NVIDIA vGPU。
6. **软件实现**：以 HAMi-core 为例理解 API 拦截、显存记账与 Kernel 提交节流。
7. **集群资源池**：调度器怎样选择节点、物理卡和份额？Kubernetes DRA 改变了什么？
8. **跨节点池化**：远程 CUDA、服务池化与显存扩展分别解决什么问题？
9. **LLM 场景**：模型常驻、KV Cache、突发流量和延迟目标如何改变选择？
10. **实验与选型**：用隔离、SLO 和单位成本指标验证收益。

## 4. 建议的章节提纲

### 第一章：为什么我们需要 GPU 共享与池化？

**本章回答：资源浪费具体是什么，以及共享带来的收益要用什么衡量。**

- 整卡分配与小任务不匹配：开发 Notebook、小模型、Embedding、轻量推理、短时批处理。
- 时间维度浪费：模型为了响应突发请求常驻，GPU 在请求间隔中空闲。
- 资源比例失衡：显存需求大但计算需求低，或者计算需求大但显存需求小。
- 集群碎片：很多卡都有少量剩余显存，但没有一张卡能满足新任务；CPU / 内存先用尽也会让同节点 GPU 闲置。
- 共享的代价：排队、缓存和带宽竞争、尾延迟上升、资源管理复杂度。
- 池化的目标：提高满足 SLO 的吞吐、减少等待和成本，而非只追求“GPU 利用率更高”。

可用一个明确标注为假设的例子：一张 80 GiB GPU 上，某服务常驻 12 GiB 显存，且请求稀疏。这个例子用于说明剩余资源，不用来推导“必然能部署 6 个服务”。

必须解释指标差异：`nvidia-smi` 的 GPU utilization 主要表示采样窗口中存在 Kernel 执行的时间比例，不等于 FLOPs 利用率，也不等于 SM 占用率。显存容量占用与访存活动同样需要区分。[指标定义][S21]

来源重点：[Orion][P01]、[Prism][P06]、[Aegaeon][P05]。

### 第二章：一块 GPU 到底有哪些可以被共享的资源？

**本章回答：究竟在“切”什么，以及为什么只切显存或 SM 都不完整。**

- GPU 设备、计算芯片与板卡的关系；教程以 CUDA 可见的 GPU 设备为主要讨论对象。
- SM，以及其中的执行单元、Tensor Core、Warp 调度资源、寄存器、L1 / Shared Memory。
- 设备显存 HBM / GDDR、内存控制器、L2 Cache；容量与带宽分别讨论。
- 工作提交队列、Copy Engine，以及 PCIe / NVLink 等互连。
- 所有分区仍依赖的板级资源，例如功率与散热预算。
- Thread → Warp → Block → Grid 的软件层级怎样映射到 SM；Hopper / Blackwell 的 Cluster 作为扩展阅读。

教学重点：**SM 数量、显存容量、显存带宽、缓存和互连带宽是不同资源维度。** 即使两个任务各有显存配额，它们仍可能争抢 HBM 带宽；即使限制 SM 数量，也不代表获得独立的内存子系统。

来源：[CUDA 编程模型][S01]、[Blackwell Tuning Guide][S03]、[MIG 资源术语][S12]。具体容量和 SM 数量必须标注对应 GPU 型号，避免把 A100 的切片比例当作所有 GPU 的通用结构。

### 第三章：CUDA 程序、CUDA Context 与 Stream

**本章回答：程序运行时，谁拥有状态，谁提交工作，谁负责排队。**

建议先用一个最小 CUDA 程序展示以下调用顺序，再展开概念：

```text
选择设备 → 分配设备内存 → 传输输入 → 向 Stream 提交 Kernel
        → 等待相应工作完成 → 获取结果 → 释放资源
```

需要讲清：

- Host 代码与 Device Kernel 的分工；`cuda*` Runtime API 与 `cu*` Driver API 的关系。
- Context 封装设备执行所需的状态与资源，包括地址空间、内存分配、Module、Stream、Event 等；它不是一块固定硬件分区。
- 通常 Runtime 管理每进程、每设备的 Primary Context；Driver API 允许显式创建和管理 Context。
- 一个进程可以使用多个 GPU，也可以显式创建多个 Context；一个 Context 可以被进程内多个 CPU 线程使用，不能机械地画成“一线程一个 Context”。
- Stream 是有序命令序列；不同 Stream 的工作在条件允许时可以重叠，但“不同 Stream”不保证并发。
- 普通独立 Context 的计算工作通常按时间复用；MPS 等机制改变跨进程并发方式。不要把这个基线扩展成所有 GPU Engine 都无法重叠。
- Context 的元数据与执行状态开销需要讨论，但不能给所有环境套用固定的几百 MB 数字。
- Context 切换不意味着把该进程全部显存搬回 CPU；显存常驻与计算执行权是两件事。

来源：[CUDA Driver API][S02]、[MPS 执行与提交模型][S04]。Green Contexts 留到后文作为对传统模型的扩展。

### 第四章：GPU 共享为什么比“给两个容器挂上设备”复杂？

**本章回答：已有多进程访问能力之后，还缺哪些资源管理语义。**

建议按五个层次组织：

| 层次 | 要解决的问题 | 典型误区 |
| --- | --- | --- |
| 可见性与访问 | 哪个进程能看到、打开哪张设备？ | `CUDA_VISIBLE_DEVICES` 自动提供租户配额 |
| 容量控制 | 谁能申请多少显存？是否包含隐式分配与运行时开销？ | 显示出来的容量变小就代表硬件隔离 |
| 执行调度 | 什么时候执行、是否能跨进程并发、能否控制执行资源？ | 多进程已运行就一定同时执行 Kernel |
| 性能与故障隔离 | 能否限制带宽干扰、保证 P99、控制设备错误影响？ | 拥有独立地址空间就能保证稳定性能 |
| 集群与远程语义 | 怎样回收、迁移、计费、跨节点访问？ | 统一调度自然产生透明远程 GPU |

应避免的绝对化说法：GPU 没有 MMU、GPU 完全不能抢占、GPU 没有独立地址空间、GPU 不支持多进程、所有 OOM 都会使整卡崩溃。普通分配失败与设备级致命故障需要分别讨论；新的驱动与分区机制也在改变部分边界。[MPS 内存保护与错误边界][S05]、[近期演进][S09]、[部分故障隔离][S10]

### 第五章：单卡共享的原生机制

**本章回答：每种机制在哪一层工作、控制什么、还共享什么。**

| 机制 | 主要控制对象 | 显存容量控制 | SM / 带宽隔离与限制 | 适合的教程定位 |
| --- | --- | --- | --- | --- |
| 单进程多 Stream | 一个应用内的命令流 | 应用自身管理 | 不因创建 Stream 自动隔离 SM 或带宽 | 先建立并发基线 |
| 普通多进程 / 时间复用 | Context 的计算执行时机 | 普通共享本身不提供每租户容量配额 | 共享 SM、缓存和内存子系统 | 最容易接入的共享 |
| MPS 动态资源限制 | 跨进程并发、active thread / execution affinity | 支持客户端设备显存上限 | 动态限制不独占指定物理 SM；仍有内存子系统竞争 | 合作型任务与小任务并发 |
| MPS 静态 SM 分区 | 客户端可使用的指定 SM 集合 | 显存配额仍需单独配置 | SM 空间划分不等于独立 HBM / L2 | 新版 MPS 的必要补充 |
| Green Contexts | 应用指定的 SM 与工作队列资源 | 不直接提供 MIG 式显存分区 | 可定位执行资源，仍不能据此宣称完整内存隔离或保证并发 | 应用内精细资源管理 |
| MIG | GPU Instance 及其 Compute Instance | GI 划分专用显存资源 | GI 提供 SM、内存子系统等硬件分区；同 GI 的多个 CI 共享该 GI 内存 | 较强隔离与稳定资源边界 |
| NVIDIA vGPU | 向 VM 暴露虚拟 GPU | 由 vGPU 类型 / 配置规定 framebuffer 等资源 | 时间切分型与 MIG-backed 型的计算隔离不同 | 虚拟机层面的共享 |

表中能力分别依据 [CUDA][S06]、[MPS][S05]、[MIG][S11] 和 [vGPU][S16]；不能把某一行的全部能力默认转移给上层调度产品。

#### 5.1 时间复用

- 区分驱动的时间调度与 Kubernetes Device Plugin 的逻辑 replica。
- Device Plugin 的 replicas 主要解决“把同一物理设备分配给多个 Pod”的准入问题，不是创建 N 块独立硬件 GPU。
- 申请两个 time-sliced 逻辑资源，不保证获得两倍计算份额；同一 Pod 还能启动多个进程，进程级调度不能直接等同于 Pod 公平性。
- 普通时间复用不赋予 replica 独立显存容量与故障域。地址空间保护和资源配额应分别讲。

依据：[GPU Operator Time-Slicing][S15]。

#### 5.2 MPS：分动态共享、静态分区和近期扩展讲

- 解释 Control Daemon、Server、Client 的关系，以及为何能减少跨进程执行串行化。
- Volta 及以后的 MPS 客户端具有独立 GPU 地址空间，且直接向 GPU 提交工作；不要照搬“所有进程共享一个地址空间”“所有 Kernel 都由 Server 代发”的旧图。[架构][S04]
- `CUDA_MPS_ACTIVE_THREAD_PERCENTAGE` 是执行资源上限，不是吞吐保证，也不是独占 SM 的声明。
- MPS 已有设备显存限制机制，不能写成“MPS 从来不能限制显存”。变量中的 pinned device memory 也不要误解为 CPU pinned host memory。[显存与动态资源控制][S05]
- 静态 SM 分区与 MIG 的差别：划分计算资源不等于划分完整内存路径。[静态模式][S05]
- r620 的 MPS v3 / cgroup 显存分区、r610 起的部分故障隔离放入“近期演进”，不要混入旧版环境的默认承诺。[v3][S08]、[显存分区][S09]、[错误边界][S10]

#### 5.3 MIG：必须解释 GI 与 CI

- GPU Instance（GI）：组合计算切片、内存切片和相关 Engine。
- Compute Instance（CI）：在 GI 内进一步划分计算资源；同一 GI 下的多个 CI 共享该 GI 的内存和部分 Engine。
- 为什么 profile 是离散组合，以及离散 profile 如何造成资源比例不匹配和碎片。
- MIG 与 MPS / 时间复用 / vGPU 可以组合，但支持条件需要按实现逐项核实。
- 重配实例、启停 MIG 模式、运行中任务的资源调整是不同操作；是否需要 reset、终止任务或重新建实例不能一概而论。
- P2P、CUDA IPC、NCCL 和多设备可见性的支持随驱动变化，应使用当前兼容表；例如不能继续无条件引用旧资料中“MIG 完全不支持 P2P”的说法。

依据：[MIG 概念][S12]、[支持表][S13]、[部署与兼容性][S14]。

#### 5.4 NVIDIA vGPU 与 vCUDA 的命名边界

- NVIDIA vGPU 是虚拟机层面的产品与技术体系，包含时间切分型、MIG-backed 型及受支持的组合；需要匹配 GPU、Hypervisor、Host / Guest Driver 和许可条件。[官方资料][S16]
- `vCUDA` 不是 NVIDIA 与 MPS、MIG 并列的统一硬件标准。若指 TKEStack，`vcuda-controller` 是 NVIDIA Driver Library 的包装层，属于软件共享路线，应放入下一章。[原项目说明][C08]
- TKEStack `vcuda-controller` 当前 README 的兼容声明止于 CUDA 11.5.1 及以前。因此适合讲技术来路，不宜直接作为新 CUDA 环境的首选实践。[兼容声明][C08]
- 可以用 `gpu-manager` 的 `tencent.com/vcuda-core` / `vcuda-memory` 说明“逻辑算力单位 + 显存单位”怎样映射到 Kubernetes 资源模型，但应明确这是项目约定。[资源定义][C09]

### 第六章：软件共享——以 HAMi 的 CUDA API 拦截为例

**本章回答：不用改应用与 GPU 芯片，软件怎样实现细粒度配额？**

建议把控制面与执行面分成两条路径讲解。

**控制面：**

1. Pod 申请逻辑 GPU 数、显存和计算份额。
2. Webhook 与 Scheduler / Extender 根据物理卡资源和策略完成分配。
3. Device Plugin 向容器注入设备、配额配置和必要的动态库。

**执行面：**

1. 应用的 CUDA 调用进入 HAMi-core 的 `libvgpu.so` 拦截层。
2. 显存申请先记账并检查配额，超出时返回分配失败；在覆盖的查询接口中返回相应逻辑显存视图。
3. Kernel 提交前进行速率控制；当前文档描述为结合利用率反馈的令牌 / 提交节流机制。
4. 允许的调用继续进入真实 CUDA Driver 和 GPU。

来源分别为 [HAMi 控制面和注入流程][C02]、[HAMi-core][C01] 和 [FAQ 的执行控制说明][C03]。

需要写透的边界：

- 本地路径中，`libvgpu.so` 主要实现逻辑视图、记账和提交控制，不把物理 GPU 变成 MIG 硬件实例。
- “25% compute”不等于永久绑定四分之一 SM，也不意味着所有模型都能得到整卡吞吐的四分之一。
- 显存配额不等于显存带宽保留；软件配额不能自动兑现所有租户的 P99。
- 拦截是入口覆盖问题，不是把全部 CUDA 行为天然接管。后续实践应核实异步分配 / Memory Pool、VMM、CUDA Graph、动态入口查询、隐式分配和多进程记账等路径。
- 不能简单说“调用 Driver API 就能绕过”：HAMi-core 本来就拦截多种 `cu*` 入口。准确的问题是调用是否经过被覆盖的拦截路径，以及应用是否能绕开该控制层。[拦截入口说明][C02]
- 显存超分必须再问：只是调度层超售，还是存在真实换页 / offload？超出物理容量时由谁兜底？不能从“支持超分”直接推导出任意应用可无限使用显存。
- HAMi 还可调度 MIG；HAMi 的控制面能力与 HAMi-core 的软件隔离能力不能混为一谈。[版本演进][C04]

本章可用 TKEStack vCUDA 作历史对照，用 KAI-Scheduler 的 sharing mode 作当前生态对照；不必把每个项目分别写成一遍相同原理。[vCUDA][C08]、[KAI-Scheduler][C07]

### 第七章：Kubernetes 怎样把 GPU 组织成资源池？

**本章回答：资源声明、集群分配和运行时执行控制分别由谁负责。**

- 传统 Device Plugin：整数扩展资源、`ListAndWatch`、`Allocate`、设备注入。
- 逻辑 replica：突破“每卡只能分配一个 Pod”的准入模型，但份额语义由插件和执行机制决定。
- Scheduler：按节点、物理卡、显存、型号、NUMA / NVLink 拓扑进行放置；binpack 与 spread 的取舍。
- 调度优化：减少碎片、保留整卡、Gang Scheduling、优先级、配额、公平性、回收与计量。
- DRA：`DeviceClass`、`ResourceSlice`、`ResourceClaim`，属性选择与容量共享。
- 分清三个成熟度：Kubernetes DRA API 的状态、厂商 DRA Driver 的状态、底层 GPU 机制实际提供的隔离能力。
- DRA 调度账本中的容量不会自动变成硬件配额；需要驱动和运行时执行控制配合。

来源：[HAMi 调度路径][C02]、[DRA 当前特性][S18]、[v1.37 演进][S19]、[NVIDIA DRA 实现][S20]。这里讲的是集群分配抽象，不默认跨节点远程执行。

### 第八章：GPU 池化的四种实现层次

**本章回答：池化究竟把什么放在一起，应用与 GPU 之间的边界在哪里。**

| 层次 | 应用 CPU 进程在哪里 | GPU 工作在哪里执行 | 核心挑战 | 可参考对象 |
| --- | --- | --- | --- | --- |
| 调度池 | 通常就在选中的 GPU 节点 | 同节点分配到的设备 | 配额、碎片、拓扑、公平性 | HAMi、KAI-Scheduler |
| 推理服务池 | 调用者可在任意节点，模型 Worker 通常在 GPU 节点 | 后端 Worker | 模型放置、权重常驻、KV 状态、请求和 token 调度 | Aegaeon |
| 远程设备池 | 可以在 CPU-only 节点 | 另一台 GPU Server | API 兼容、Context 状态、网络传输、同步、故障恢复 | Lupine / HAMi Remote、Gleam |
| 显存 / 内存扩展 | 随系统与软件设计变化 | GPU 访问本地、主机或远端的数据 | 数据放置、访问延迟、迁移、带宽、一致性 | UVM、offload、特定互连与内存管理方案 |

以上是教程分类，不意味着这些技术都提供同样的设备接口。[远程 GPU][C05]、[Aegaeon][P05]、[Prism][P06]、[Unified Memory][S17]

远程 CUDA 可按这个调用关系解释：

```text
节点 A：应用 / CUDA 客户端库
        ↓ 远程调用与数据传输
节点 B：远程运行时 / CUDA Driver / Context / GPU
```

解释网络成本时，可在“串行关键路径、尚未考虑重叠”的条件下使用近似分解：GPU 执行时间 + 同步调用次数 × RTT + 传输字节数 / 有效带宽 + 序列化和排队开销。然后讨论异步批量提交、权重缓存、数据就地处理如何减少开销。[Gleam][P10]

必须说明：

- “可以访问远程 GPU”不等于“任意 CUDA 应用都兼容”或“接近本地性能”。
- HAMi v2.11 的当前远程实现会独占整个 Server；远程可达与远程细粒度共享需要分别证明。[当前限制][C05]
- Prism 采用面向推荐模型的图级分离，不应写成通用 CUDA API remoting；与 LLM 领域其他同名 Prism 系统也应区分。[论文][P06]
- 统一虚拟地址、UVM、P2P、NVLink 和模型并行各有语义；多卡显存不会仅因“加入资源池”就自动成为具有相同本地带宽的一块显存。[Unified Memory][S17]

### 第九章：LLM 场景为什么需要再做一层资源管理？

**本章回答：通用 GPU 共享机制如何与推理引擎的调度和内存管理衔接。**

- 权重常驻、KV Cache 随并发与上下文变化、激活和临时 workspace 产生峰值。
- 请求的到达率、输入输出长度、batch 和延迟目标都会改变合适的共享份额。
- 单个模型服务的多用户 batching、多个独立模型进程共享 GPU、多个模型在服务池里迁移，是三个不同层次。
- 推理引擎内部显存管理与平台租户配额不是同一层控制。例如 vLLM 的 `gpu_memory_utilization` 是当前实例的配置，不是为其他进程设置显存隔离。[当前参数文档][S22]
- Prefill / Decode 拆分、模型副本调整、token 级调度、权重和 KV 状态迁移，是服务池的进一步问题。
- 以 Aegaeon 展示“模型与 GPU 不必永久绑定”的服务池思路，但把论文中的资源节省数字限定在其模型市场和负载条件下，不能外推成普遍收益。[Aegaeon][P05]

### 第十章：如何实验、选型与验证收益？

建议采用一个连续案例：**高优先级在线推理 + 低优先级批处理 / 训练任务**。先建立独占基线，再逐步更换共享机制。

| 实验 | 要验证的问题 | 关键观测 |
| --- | --- | --- |
| 独占基线 | 每个任务独占时需要多少资源？ | 吞吐、延迟、显存峰值、SM 与带宽活动 |
| 普通多进程 / 时间复用 | 准入共享能否提高整体效率？ | 时间线、排队、P99、显存竞争 |
| MPS 动态共享 | 跨进程并发何时有益？ | Kernel 重叠、SM 限制、带宽干扰 |
| MPS 静态分区 / Green Contexts | 固定执行资源是否改善可预测性？ | 资源规模与延迟曲线、空闲资源浪费 |
| MIG | 硬件边界能控制哪些干扰？ | 容量 / 带宽、P99、profile 碎片 |
| HAMi-core | 显存与计算配额如何生效？ | 配额内外分配、实际占用、提交节流、覆盖边界 |
| HAMi Remote / 其他远程方案 | 网络和调用模式如何影响收益？ | RTT、字节数、同步次数、吞吐与尾延迟 |
| 集群放置 | binpack / spread 和拓扑感知如何影响等待？ | 碎片、排队、可容纳任务数、跨节点流量 |

LLM 指标建议包含 TTFT、TPOT / ITL、端到端 P95 / P99、满足 SLO 的 goodput、每请求或每 token 成本。硬件指标之外，还应记录 Context / 框架开销、配额与实际峰值，以及是否超售。

应在固定环境下比较相同工作负载与流量，分别测试计算密集与带宽密集组合。研究表明 MPS、MIG 的收益高度依赖工作负载；即使 MIG 划分资源，功率等共享因素仍可能引起干扰。[2026 对比研究][P07]、[系统级表征][P09]

## 5. 后续成文时的关键对照结论

| 读者的实际需求 | 优先研究的路线 | 选择时必须核实 |
| --- | --- | --- |
| 团队内小任务，提高接入密度 | 时间复用、软件配额 | 显存峰值、尾延迟、进程公平性 |
| 合作型 CUDA 多进程，单任务不能跑满 GPU | MPS | Kernel 互补性、执行资源限制与带宽竞争 |
| 应用内为关键工作预留执行资源 | Green Contexts | 资源粒度、工作队列、仍共享的内存资源 |
| 需要较强的租户资源隔离 | MIG；VM 场景再看 MIG-backed vGPU | SKU、profile、错误边界、通信支持和重配成本 |
| 非 MIG 卡或需要灵活显存配额 | HAMi-core 等软件方案 | CUDA 路径覆盖、信任边界、实际 QoS |
| 集群统一分配各种 GPU 资源 | HAMi / KAI 等调度体系，结合 DRA 演进 | 分配语义与运行时配额是否一致 |
| CPU-only 节点透明使用其他节点 GPU | 远程 CUDA / GPU disaggregation | API 兼容、网络成本、多租户支持状态 |
| 大量流量稀疏、需求不同的模型 | 模型 / 请求 / token 级服务池 | 权重与 KV 状态、冷启动、SLO、数据迁移 |

这张表是写作与调研顺序建议，不替代实际基准测试。不同层次可以组合，不能只根据产品名称推断隔离等级。

## 6. 资料地图：官方文档与一手工程资料

### 6.1 NVIDIA、CUDA、Kubernetes 与框架文档

| 编号 | 资料 | 时效或版本信息 | 推荐阅读目的 |
| --- | --- | --- | --- |
| S01 | [CUDA Programming Model][S01] | 当前在线文档，2026 年检索 | 计算层级与硬件映射 |
| S02 | [CUDA Driver API][S02] | 页面更新于 2026-10-31 | Context、Primary Context、Runtime / Driver 互操作 |
| S03 | [Blackwell Tuning Guide][S03] | 检索时页面标注 CUDA 13.5 | SM、寄存器、Shared Memory、L2、设备内存 |
| S04 | [MPS Architecture][S04] | 固定 r620 版本 | 普通 Context 调度基线与现代 MPS 提交路径 |
| S05 | [When to Use MPS][S05] | 固定 r595 版本 | 地址空间、显存限额、动态限制、静态分区 |
| S06 | [CUDA Green Contexts][S06] | 页面更新于 2026-10-31 | 资源划分、Runtime API、与 MPS 对照 |
| S07 | [Control How Your GPU Shares Work with Green Contexts][S07] | 2026-10-06，NVIDIA 技术博客 | 适合教程的动机与时间线案例 |
| S08 | [Multi-Process Service r620][S08] | 更新于 2026-11-11 | MPS v3 能力入口与接口边界 |
| S09 | [MPS v3 Memory Partitioning][S09] | r620；CUDA 13.4+、cgroup v2、非 MIG | 原生显存配额、软硬限额、dmem / misc 与限制 |
| S10 | [MPS Common Tasks][S10] | r620；含 r610 起的部分故障隔离说明 | 新版分区管理及错误边界 |
| S11 | [MIG Introduction][S11] | 更新于 2026-11-04 | GPU 计算与内存路径的硬件隔离 |
| S12 | [MIG Concepts][S12] | 当前官方文档；部分示例采用 A100 | GI、CI、内存切片与计算切片 |
| S13 | [MIG Supported GPUs][S13] | 更新于 2026-11-04 | SKU 级支持与最大实例数 |
| S14 | [MIG Deployment Considerations][S14] | 当前官方文档 | 驱动、reset、P2P、IPC、MPS 的条件 |
| S15 | [GPU Operator: Time-Slicing GPUs][S15] | 当前文档 | replicas、无容量配额、请求数量与实际算力的差别 |
| S16 | [NVIDIA AI Enterprise: MIG-Backed vGPU][S16] | Release 8 当前分支 | VM 虚拟化、MIG 与时间切分的组合 |
| S17 | [CUDA Unified Memory][S17] | 当前官方文档 | 统一内存、驻留和数据迁移的语义 |
| S18 | [Kubernetes DRA Features][S18] | Consumable Capacity 自 v1.36 为 Beta | 多 Claim 消费设备容量的调度模型 |
| S19 | [Kubernetes v1.37: DRA Updates][S19] | 2026-09-03 | fractional capacity range 等近期变化 |
| S20 | [GPU Operator: DRA Driver for NVIDIA GPUs][S20] | 文档介绍驱动 v0.5.1 | 与 Device Plugin 对照，厂商 Alpha 特性边界 |
| S21 | [NVIDIA System Management Interface][S21] | 当前官方手册 | utilization 与内存指标定义 |
| S22 | [vLLM Engine Arguments][S22] | stable 在线文档，检索于 2026-11-18 | 区分实例自身显存配置与平台租户隔离；不固定引用易变默认值 |
| S23 | [Kubernetes v1.34: DRA has graduated to GA][S23] | 2025-09-01 | 区分核心 API GA 与后续可选特性的成熟度 |

### 6.2 开源项目与社区实践

| 编号 | 资料 | 状态或日期 | 使用方式 |
| --- | --- | --- | --- |
| C01 | [HAMi-core][C01] | 当前主仓库 | 用户态 CUDA 拦截与执行控制的源码入口 |
| C02 | [HAMi GPU Virtualization Principles][C02] | 检索时版本 v2.11.0 | 组件职责、资源声明、调度、动态库注入与调用路径 |
| C03 | [HAMi FAQ][C03] | 当前文档 | 配额、软件隔离、框架兼容与故障排查；涉及硬件结论需与 NVIDIA 文档交叉核对 |
| C04 | [HAMi v2.11.0 Release][C04] | 2026-11-04 | Remote CUDA、Flexible-MIG、NUMA 等当前工程进展 |
| C05 | [HAMi v2.11 Remote GPU in Practice][C05] | 2026-11-12 | CPU-only 客户端、Lupine 路径、当前整 Server 预留限制 |
| C06 | [HAMi becomes a CNCF incubating project][C06] | 2026-07-15，维护者发布 | 社区发展与生态集成背景，不作性能结论依据 |
| C07 | [KAI-Scheduler GPU Sharing][C07] | 当前仓库文档 | 分配模式与执行控制分层；按当前 sharing mode 判断是否有显存强制限制 |
| C08 | [TKEStack vcuda-controller README][C08] | 兼容声明为 CUDA 11.5.1 及以前 | vCUDA 概念与历史路线；非近期 CUDA 实践基线 |
| C09 | [TKEStack gpu-manager README][C09] | 历史项目接口，当前可读取 | `vcuda-core`、`vcuda-memory` 的资源单位与 Kubernetes 接入 |

社区资料优先选择项目维护者、CNCF 和作者仓库。诸如“10 倍利用率”“节省 82% GPU”之类的数字应回到对应实验或生产负载解释，不直接当作通用选型收益。

## 7. 论文地图：以 2024—2026 年为主

以下条目核对了论文摘要、作者公开材料或会议主页；Aegaeon 另核对了作者公开 PDF 的问题定义与贡献。此处整理的是适用问题和阅读方向，尚未复现论文实验。

| 编号 | 论文 / 一手链接 | 年份与发表状态 | 最值得带入教程的问题 |
| --- | --- | --- | --- |
| P01 | [Orion: Interference-aware, Fine-grained GPU Sharing for ML Applications][P01] | EuroSys 2024；[作者代码][P01-code] | 算子级拦截与干扰感知调度，为什么进程级配额还不够 |
| P02 | [ParvaGPU: Efficient Spatial GPU Sharing for Large-Scale DNN Inference in Cloud Environments][P02] | SC 2024；arXiv 页面说明会议接收 | MIG + MPS 组合、SLO、内外部碎片 |
| P03 | [LithOS: An Operating System for Efficient Machine Learning on GPUs][P03] | SOSP 2025；[会议接收列表][P03-conf] | TPC 级调度、Kernel atomization、资源重新分配与功耗管理 |
| P04 | [Efficient Performance-Aware GPU Sharing with Compatibility and Isolation through Kernel Space Interception][P04] | USENIX ATC 2025；系统名 KRYPTON | 用户态 API 拦截之外，内核命令缓冲拦截怎样改善兼容与隔离 |
| P05 | [Aegaeon: Effective GPU Pooling for Concurrent LLM Serving on the Market][P05] | SOSP 2025；作者公开 PDF | token 级模型扩缩容、组件复用与 KV 状态同步，理解服务池化 |
| P06 | [GPU-Disaggregated Serving for Deep Learning Recommendation Models at Scale][P06] | NSDI 2025；系统名 Prism | 图级 CPU / GPU 资源解耦、RDMA 与拓扑 / SLO 调度；不等同于通用 CUDA remoting |
| P07 | [A comprehensive evaluation of spatial co-execution on GPUs using MPS and MIG technologies][P07] | The Journal of Supercomputing 2026；arXiv v2 更新于 2026-04-29 | 按工作负载比较 MPS 与 MIG，观察内存竞争、吞吐和能耗 |
| P08 | [Performance Isolation for Inference Processes in Edge GPU Systems][P08] | IEEE Access 2026；arXiv v3 更新于 2026-07-13 | MPS、MIG、Green Contexts 的时延可预测性，边缘设备条件 |
| P09 | [Taming GPU Underutilization via Static Partitioning and Fine-grained CPU Offloading][P09] | arXiv 2026-04-09；页面注明将发表于 ISC 2026 | 计算 / 显存切片比例不匹配，板级功率竞争及 CPU offload |
| P10 | [Gleam: Adaptive Network-Efficient CUDA API Remoting for Cross-Device GPU Sharing over LANs][P10] | arXiv 预印本，2026-07-25；未据此确认正式会议发表 | 远程调用频率、网络带宽、缓存、异步执行和 Context 一致性 |
| P11 | [Behind Bars: A Side-Channel Attack on NVIDIA MIG Cache Partitioning Using Memory Barriers][P11] | USENIX Security 2026 | 提醒读者硬件资源分区不代表不存在侧信道，隔离结论要限定对象与威胁模型 |

建议阅读顺序：**官方 CUDA / MPS / MIG → HAMi-core → Orion / ParvaGPU → LithOS / KRYPTON → Aegaeon / Prism → 2026 对比研究与远程 CUDA。**

经典 rCUDA、早期 vCUDA、TGS、早期碎片调度论文可以作为技术来路补充，不作为“近期能力”依据。涉及新 CUDA、Blackwell 或新驱动的结论应优先使用对应版本官方资料。

## 8. 建议的成文组织与插图计划

如果保持一篇长教程，可沿用第 4 节十章结构；如果拆成系列，建议分为：

1. **基础篇**：GPU 硬件、CUDA 程序、Context、Stream 与共享难点。
2. **单卡机制篇**：时间复用、MPS、Green Contexts、MIG、NVIDIA vGPU。
3. **软件与云原生篇**：HAMi-core、vCUDA 技术来路、Kubernetes / DRA、资源池调度。
4. **跨节点与实践篇**：远程 CUDA、LLM 服务池、实验与选型。

以下是调研阶段规划的六幅候选图。完整教程已完成 GPU 资源、CUDA Context / Stream、MIG GI / CI、HAMi 双路径与四类池化共五幅插图；时间 / 空间共享另用正文与机制对照表解释。

| 图 | 需要表达的准确关系 |
| --- | --- |
| GPU 资源结构 | SM 内部资源与 L2、显存控制器、显存、互连的层级，不把显存画进 SM |
| CUDA 执行路径 | CPU 进程 → Runtime / Driver → Context / Stream → GPU 工作队列与执行资源 |
| 时间 / 空间共享对照 | 横轴时间、纵轴执行资源；明确 MPS 动态共享、静态分区与 MIG 的差别 |
| MIG GI / CI | GI 包含其内存和多个 CI，同一 GI 的 CI 共享该 GI 内存 |
| HAMi 双路径 | 控制面分配与容器内 CUDA 拦截分别连线，避免把 Scheduler 画成每次 Kernel 调用的必经路径 |
| 四种池化边界 | 调度池、服务池、远程设备、内存扩展各自的应用 / GPU / 数据位置 |

实际绘制时遵循本仓库的手绘技术示意图规范，以 `assets/illustrations/hand-drawn-style-reference.png` 为视觉参考，图的组件、连接和流向服从已核实的技术语义。

[S01]: https://docs.nvidia.com/cuda/cuda-programming-guide/01-introduction/programming-model.html
[S02]: https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/driver-api.html
[S03]: https://docs.nvidia.com/cuda/blackwell-tuning-guide/index.html
[S04]: https://docs.nvidia.com/deploy/mps/620/architecture.html
[S05]: https://docs.nvidia.com/deploy/mps/595/when-to-use-mps.html
[S06]: https://docs.nvidia.com/cuda/cuda-programming-guide/04-special-topics/green-contexts.html
[S07]: https://developer.nvidia.com/blog/control-how-your-gpu-shares-work-with-green-contexts/
[S08]: https://docs.nvidia.com/deploy/mps/620/index.html
[S09]: https://docs.nvidia.com/deploy/mps/620/mpsv3-memory-partitioning.html
[S10]: https://docs.nvidia.com/deploy/mps/620/common-tasks.html
[S11]: https://docs.nvidia.com/datacenter/tesla/mig-user-guide/latest/introduction.html
[S12]: https://docs.nvidia.com/datacenter/tesla/mig-user-guide/latest/concepts.html
[S13]: https://docs.nvidia.com/datacenter/tesla/mig-user-guide/latest/supported-gpus.html
[S14]: https://docs.nvidia.com/datacenter/tesla/mig-user-guide/latest/deployment-considerations.html
[S15]: https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/gpu-sharing.html
[S16]: https://docs.nvidia.com/ai-enterprise/release-8/latest/infra-software/vgpu/features/mig-backed-vgpu.html
[S17]: https://docs.nvidia.com/cuda/cuda-programming-guide/04-special-topics/unified-memory.html
[S18]: https://kubernetes.io/docs/concepts/resource-management/dynamic-resource-allocation/dra-features/
[S19]: https://kubernetes.io/blog/2026/09/03/kubernetes-v1-37-dra-updates/
[S20]: https://docs.nvidia.com/datacenter/cloud-native/gpu-operator/latest/dra-intro-install.html
[S21]: https://docs.nvidia.com/deploy/nvidia-smi/index.html
[S22]: https://docs.vllm.ai/en/stable/configuration/engine_args/
[S23]: https://kubernetes.io/blog/2025/09/01/kubernetes-v1-34-dra-updates/
[C01]: https://github.com/Project-HAMi/HAMi-core
[C02]: https://project-hami.io/docs/core-concepts/gpu-virtualization
[C03]: https://project-hami.io/docs/faq
[C04]: https://github.com/Project-HAMi/HAMi/releases/tag/v2.11.0
[C05]: https://project-hami.io/blog/hami-v2-11-remote-gpu
[C06]: https://www.cncf.io/blog/2026/07/15/hami-becomes-a-cncf-incubating-project/
[C07]: https://github.com/kai-scheduler/KAI-Scheduler/blob/main/docs/gpu-sharing/README.md
[C08]: https://raw.githubusercontent.com/tkestack/vcuda-controller/master/README.md
[C09]: https://raw.githubusercontent.com/tkestack/gpu-manager/master/README.md
[P01]: https://fotstrt.github.io/files/2024-orion.pdf
[P01-code]: https://github.com/eth-easl/orion
[P02]: https://arxiv.org/abs/2409.14447
[P03]: https://arxiv.org/abs/2504.15465
[P03-conf]: https://sigops.org/s/conferences/sosp/2025/accepted.html
[P04]: https://www.usenix.org/conference/atc25/presentation/zhang-shulai
[P05]: https://ennanzhai.github.io/pub/sosp25-aegaeon.pdf
[P06]: https://www.usenix.org/conference/nsdi25/presentation/yang
[P07]: https://arxiv.org/abs/2604.22430
[P08]: https://arxiv.org/abs/2601.07600
[P09]: https://arxiv.org/abs/2604.08451
[P10]: https://arxiv.org/abs/2607.23115
[P11]: https://www.usenix.org/conference/usenixsecurity26/presentation/gu-cheng
