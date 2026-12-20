# 从 CUDA 上下文到 GPU 资源池：理解 GPU 切分、共享与池化

> 资料与版本核对日期：**2026-11-18**。本文以 NVIDIA GPU、CUDA 和 Kubernetes 为主，重点解释机制及其边界。示例用于教学，文中的容量与负载是说明问题的假设，未将其写成实机性能结果。
>
> 阅读基础：了解进程、线程和容器即可；Kubernetes 相关知识在第七章再引入。首次阅读建议顺序读完前六章，再按需要阅读池化、LLM 和实验章节。原始资料地图见[调研提纲](research-outline.md)。

一块 GPU 可以同时被多个程序使用，但“能使用”与“可以按配额稳定交付”之间，还有很长一段距离。同样，把一百块 GPU 放进一个调度系统，不代表一个 CPU 进程就能透明访问其中任意一块卡，更不代表这些卡的显存自动合并。

本文围绕一个贯穿案例展开：平台上有在线推理服务 A、低流量推理服务 B，以及允许排队的离线任务 C。它们都不足以持续用满一张 GPU。我们希望让它们共享资源，同时回答四个问题：**显存怎样限制，Kernel 怎样执行，邻居怎样影响自己，资源怎样跨节点分配。**

## 阅读导航

1. [为什么需要共享与池化](#motivation)
2. [先把一张 GPU 拆成几类资源](#hardware)
3. [CUDA 程序怎样使用 GPU：Context、Stream 与 Kernel](#cuda)
4. [为什么多进程访问还不是完整的资源共享](#isolation)
5. [原生机制：时间复用、MPS、Green Contexts、MIG 与 vGPU](#native)
6. [HAMi：从 API 拦截到资源配额](#hami)
7. [从单卡共享到 Kubernetes 资源池](#kubernetes)
8. [四种池化方式到底有什么不同](#pooling)
9. [把这些机制放回 LLM 推理场景](#llm)
10. [怎样做实验与技术选型](#experiments)
11. [近期变化与参考资料](#references)

<a id="motivation"></a>

## 一、为什么需要共享与池化

### 1.1 整卡分配为什么会浪费

假设 A 的权重和运行时状态需要约 12 GiB 显存，B 需要约 8 GiB，而可用设备有几十 GiB 显存。如果每个服务都申请整卡，平台可能为两个低流量服务占用两张卡。即使没有请求，模型仍然常驻显存，调度器也不能把这部分空闲算力交给 C。

另一种情况是 A 和 B 已经放在同一节点，但一张卡只剩 6 GiB，另一张只剩 7 GiB。一个需要连续获得 10 GiB 设备显存的新进程，通常不能因为“总共还剩 13 GiB”就顺利启动。这是**资源碎片**：总量够，但没有满足分配约束的位置。

浪费还可能来自节点配比。某 GPU 节点的 CPU 或系统内存已分配完，卡却仍然空闲；另一个 CPU 节点资源充足，却没有本地 GPU。单卡共享主要解决卡内利用问题，跨节点解耦才可能缓解这类 CPU/GPU 配比失衡。两者的实现成本完全不同。

![GPU 的时间空闲与容量碎片](assets/06-idle-and-fragmentation.png)

*图 1：左侧是执行时间上的空闲，右侧是无法合并满足单卡申请的容量碎片。时间线与容量比例只为说明概念，不是测量结果。*

### 1.2 不要用一个“利用率”解释所有问题

`nvidia-smi` 中常见的 GPU utilization，主要描述采样窗口内 GPU 执行活动的时间情况。它不是“理论 FLOPS 已经发挥了多少”的精确读数。一个持续运行、但受内存带宽限制的 Kernel，也可能让这个数字很高。[指标定义][S21]

判断是否适合共享，需要同时看：

| 观察对象 | 要回答的问题 | 对共享的影响 |
| --- | --- | --- |
| 时间 | 请求之间是否有大量空闲间隔 | 可以通过复用空闲时间增加吞吐 |
| 计算 | Kernel 是否占满 SM、Tensor Core 等执行资源 | 决定计算侧还有多少并发空间 |
| 带宽 | HBM、L2 或互连是否成为瓶颈 | 两个带宽密集任务可能严重互相干扰 |
| 容量 | 权重、KV Cache 和临时内存占多少 | 算力空闲时，显存也可能已经无法容纳邻居 |
| 业务 | TTFT、每 Token 延迟和尾延迟允许多大波动 | 决定可接受的超售和干扰程度 |

因此，平台的目标应当是**在满足业务延迟与成功率要求时，提高有效吞吐、降低单位成本**。把一个没有完成有效工作的设备指标推到 100%，不代表资源治理成功。后文会把这一目标落实到实验指标上。

### 1.3 先统一几个词

**共享**是多个工作负载使用同一物理资源，可以轮流用，也可以同时用。**切分**强调把资源变成可分配的份额，份额可能是软件配额，也可能是硬件资源集合。**虚拟化**强调应用看到的是经过抽象的设备视图；它可以发生在进程、容器或虚拟机层面。

**池化**至少有四种含义：统一调度设备、统一承载模型请求、让 CPU 进程访问远程 GPU，以及扩展应用可用的存储层次。它们解决的问题、暴露的接口和数据路径都不同。遇到“GPU 池化”产品时，首先问它的分配单位是卡、进程、请求、Token，还是内存页。[HAMi][C02]、[Prism][P06]、[Aegaeon][P05]

<a id="hardware"></a>

## 二、先把一张 GPU 拆成几类资源

### 2.1 GPU 不是一根可以任意分段的“算力条”

![GPU 的计算、存储与数据通路](assets/01-gpu-resources.png)

*图 1：逻辑资源关系示意。图中的连线用于解释数据访问，不表示具体芯片的物理布线；不同架构的 SM、缓存和互连组织会变化。*

可以把一张 GPU 先理解成四组资源。

第一组是**执行资源**。GPU 包含多个 SM（Streaming Multiprocessor，流式多处理器）。SM 内有线程执行所需的寄存器、调度部件，以及不同类型的执行单元；Tensor Core 用于特定矩阵运算。共享内存和 L1 的组织随架构变化。切出几个 SM，并不等于同时切出了同比例的所有外围资源。[CUDA 编程模型][S01]、[Blackwell 调优指南][S03]

第二组是**存储容量与访问通路**。设备全局内存通常由 HBM 或 GDDR 提供，SM 通过缓存、内存分区和控制器访问它。显存“容量够不够”和“带宽够不够”是两个独立问题：两个各占 8 GiB 的任务可能都能分配成功，却在读取权重时争抢带宽。

第三组是**数据搬运资源**。Copy Engine、PCIe、NVLink 等参与 CPU/GPU 或 GPU/GPU 数据传输。某些拷贝可以与计算重叠，但要满足设备能力、缓冲区类型和依赖关系等条件；不能因为有独立拷贝引擎，就假设所有搬运都是免费的。[异步执行][S24]

第四组是**整卡及平台级约束**，例如功率、散热、PCIe 链路和设备级管理。即便计算与显存已分区，它们仍可能共享这些外层条件。硬件分区能显著改善隔离，但不应解释成“两个租户处于完全没有共同依赖的两台机器”。[MIG 部署约束][S14]

### 2.2 算力百分比究竟是什么意思

当一个系统让用户申请“25% GPU”时，至少可能表达四种不同语义：

1. 调度器只按 25 记账，运行时仍允许任务竞争整卡。
2. 每段时间只允许提交一定数量的工作，形成平均使用限制。
3. 限制可用的活动线程或执行资源上限，但不承诺独占固定 SM。
4. 为任务分配一个固定的 SM 集合，其他任务不能在这些 SM 上执行。

它们都可能在界面上显示“25%”，但延迟、突发能力和互相干扰程度不同。后文的 time-slicing、HAMi 节流、MPS 动态限制和静态分区，正好覆盖这些差别。[MPS 资源供应][S05]、[HAMi 配置][C10]

可以用一个资源向量描述任务，而不是只写一个百分比：

```text
任务需求 =（显存容量，计算资源，显存带宽，互连需求，延迟目标）
```

这个向量不是 CUDA 的某个 API，而是一种分析方法。它提醒我们：容量限制、执行限制和性能保证需要分别寻找执行机制。

<a id="cuda"></a>

## 三、CUDA 程序怎样使用 GPU：Context、Stream 与 Kernel

### 3.1 先看一个最小的工作流程

CUDA 程序通常包含运行在 CPU 上的 Host 代码，以及运行在 GPU 上的 Device 代码。Host 选择设备、准备数据、申请显存、提交 Kernel，最后等待结果。这里的 Kernel 是一次提交到 GPU 执行的设备函数，不是操作系统内核。

典型流程如下：

```text
CPU 准备输入
  → 建立或取得 CUDA Context
  → 分配设备内存
  → 把输入复制到设备
  → 提交 Kernel
  → 把结果复制回来
  → 等待完成并释放资源
```

在 C/C++ 中，`cudaMalloc`、`cudaMemcpyAsync` 等属于 **CUDA Runtime API**；`cuMemAlloc`、`cuLaunchKernel` 等属于更底层的 **CUDA Driver API**。Runtime 为常用编程方式提供便利，Driver API 则显式暴露 Context、模块和函数等对象。两者可以互操作，但必须遵守上下文和资源的归属关系。[Driver API 与 Runtime 的关系][S02]

常见路径可以画成：

```text
PyTorch / 推理引擎 / CUDA C++ 程序
           ↓
Runtime、cuBLAS 等库，或直接使用 Driver API
           ↓
用户态 CUDA 驱动 libcuda
           ↓
内核态 NVIDIA 驱动与 GPU
```

这不是所有版本的完整调用图，但足以解释为什么拦截 Driver API 能覆盖许多上层框架，也解释了为什么只替换 `cudaMalloc` 一个符号并不够。

![CUDA 调用层次与 Context 的资源归属](assets/08-cuda-call-and-context.png)

*图：左侧是调用方向，右侧是进程中的资源归属。Context 由驱动管理，不是 GPU 前的一层独立硬件。*

### 3.2 Thread、Warp、Block、Grid 与 SM 的关系

假设要把两个长度为 N 的向量相加，我们可以让一个 CUDA thread 计算一个元素。一次 Kernel 启动创建一个 grid，grid 内包含多个 thread block，block 内再包含多个 thread。

```cpp
__global__ void add(const float* a, const float* b, float* c, int n) {
    int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) c[i] = a[i] + b[i];
}

// 下面的 <<<...>>> 是 Kernel 启动语法。
add<<<(n + 255) / 256, 256, 0, stream>>>(d_a, d_b, d_c, n);
```

执行时，block 被分派到 SM；一个 block 的线程按 warp 分组，NVIDIA 当前 CUDA 执行模型中 warp 通常为 32 个线程。同一 SM 可以驻留多个 block，但能驻留多少，受寄存器、共享内存、线程数和架构限制。一个 Kernel 可以使用多个 SM，也可能因为工作量太小而只使用少量 SM。[线程层次与执行模型][S01]

由此可以理解两种常见空闲：一是某个进程提交的工作不足以铺满 GPU；二是资源约束让 Kernel 无法充分使用所有执行单元。多个任务一起运行能否改善这种空闲，要看它们是否允许并发，以及争用的是否恰好是同一种资源。

![CUDA Grid、Block、Warp 与 SM 的映射](assets/07-grid-block-warp-sm.png)

*图：左侧展开线程层次，右侧展示一种可能的 Block 驻留状态。省略号表示未逐个画出的线程；SM 数量与分配关系均为示意。*

### 3.3 Context 是什么

**CUDA Context 是应用使用某个 CUDA 设备时的一组执行状态与资源归属环境。** 它涉及设备虚拟地址空间、内存分配、已加载模块、Stream、Event 及其他驱动状态。可以把它理解为“这个应用在这张设备上的 CUDA 世界”。[Context 模型][S02]

这里有三个容易误解的地方。

第一，Context 不是物理切片。创建两个 Context，不会自动把 SM 和显存各切一半。两个 Context 的资源可能仍然来自同一张卡的公共容量。

第二，Context 不等于 CPU 线程。多个 Host 线程可以按照 CUDA 的规则使用同一个 Context，线程也可以切换当前 Context。Driver API 中的“当前上下文”与调用它的 Host 线程有关，不能理解成一个进程永远只有一个不可切换的隐含句柄。

第三，Context 不等于进程的一对一映射。常见 Runtime 程序会使用进程在每个设备上的 Primary Context；一个进程访问多张 GPU，就涉及多个设备的 Context。Driver API 也允许程序显式创建其他 Context。[Primary Context 与互操作][S02]

![进程、Context 与 Stream 的归属和普通 Context 时间复用](assets/02-cuda-contexts.png)

*图：上半部分表示对象归属，下半部分表示普通独立 Context 在计算引擎上的时间复用；图中不包含 MPS、Green Contexts 等特殊机制，也不表示所有拷贝引擎都必须串行。*

### 3.4 Primary Context 为什么重要

同一个进程中的多个库，如果各自建立独立 Context，内存与句柄的协作会更复杂。CUDA 为每个进程使用的每个设备提供 Primary Context，使 Runtime 及遵守相应规则的库可以在这一上下文中协作。

例如，PyTorch 调用某 CUDA 库时，通常不需要应用为每个算子创建一个新 Context。它们可以使用当前进程在设备上的公共执行环境。换成另一个进程，即使设备编号相同，也不会因此获得同一个可直接使用的地址空间。[Primary Context API][S25]

所以：

```text
同一进程、多条 Stream：可以属于同一 Context
不同进程、同一 GPU：通常各有自己的 Context 与地址空间
同一进程、多张 GPU：通常分别使用各设备上的 Context
```

CUDA IPC、外部内存导入等机制可以显式共享特定对象，但需要额外协议和生命周期管理；不能把进程 A 的设备指针数值直接交给进程 B，就当作共享完成。[CUDA IPC][S26]

Context 的生命周期也会影响共享。Runtime 可以在需要时初始化 Primary Context；较新的 CUDA 中，`cudaSetDevice` 就会完成相应初始化。首次使用还可能叠加模块加载、库初始化等成本，所以冷启动耗时不能全部归因于 Kernel 执行。

在 Driver API 中，`cuDevicePrimaryCtxRetain` 保留一个 Primary Context 引用，但不会自动把它设为调用线程的当前 Context；显式使用时还要安排当前上下文。相反，`cudaDeviceReset` 会重置相应 Primary Context 的资源状态，同进程中依赖它的其他库也会受到影响，不能把它当作只清理自己一个对象的局部操作。[Primary Context API][S25]、[Runtime 初始化与清理][S34]

### 3.5 Stream 是提交顺序，不是预订的物理流水线

**Stream 表示一串有序提交的操作。** 同一 Stream 中的拷贝和 Kernel 遵守顺序约束；不同 Stream 之间，可以通过 Event 建立依赖，也可能在硬件资源允许时重叠执行。[Stream 与 Event][S24]

例如：

```text
Stream 0：复制 A0/B0 → 计算 C0 → 复制 C0 回 CPU
Stream 1：复制 A1/B1 → 计算 C1 → 复制 C1 回 CPU
```

两条 Stream 操作不同数据，程序表达了并发机会。但它没有保证 GPU 一定同时执行两个 Kernel：可能是一个 Kernel 已占满资源，也可能被默认 Stream 的同步语义、其他依赖或设备能力限制。Stream priority 同样是调度提示，不是抢占式延迟保证。

异步调用返回，只表示 CPU 可以继续工作，不能据此读取尚未完成的结果。通常用 `cudaStreamSynchronize` 等待一条 Stream，或用 Event 协调跨 Stream 依赖。Host/Device 拷贝要获得预期重叠，还需要合适的内存与硬件条件，常见做法是使用页锁定 Host 内存。[异步执行约束][S24]

![CUDA Stream 与 Event 的依赖时序](assets/09-stream-event-order.png)

*图：Kernel B 只有在 Event E 完成后才可以开始；CPU 的提交调用已经返回，并不意味着这些设备工作已经完成。横向位置表示先后，不代表实测耗时。*

### 3.6 普通多进程怎样共享计算引擎

在普通独立 CUDA Context 的模型下，来自同一个 Context 的工作可以通过不同队列并发；不同 Context 的计算工作由 GPU 的时间片调度机制交替执行。这正是 MPS 试图改善的场景：A 的 Kernel 不足以填满 GPU，但 B 的计算工作不能简单地利用同一时间片中的全部空洞。[MPS 架构背景][S04]

上下文切换需要管理和切换执行状态，会带来调度成本。但是，**切换 Context 不等于把这个进程的全部显存搬回 CPU**。显存分配可以继续驻留，另一个 Context 获得执行机会时，这些分配仍占容量。执行时分复用与内存换页是不同机制。

每个进程还可能产生 Context、库、内存池、图执行对象等额外开销。不存在适用于所有 GPU、CUDA 和框架版本的固定“一个 Context 必然占 X MiB”公式。许多小进程并排运行时，要用实际环境测量这些重复开销，而不是只把模型权重相加。[HAMi 的 Context 开销处理][H05]

### 3.7 动手观察一次 Context 和两条 Stream

本目录提供完整示例：[context_stream_demo.cu](examples/context_stream_demo.cu)。它在一个进程中使用设备的 Primary Context，创建两条非阻塞 Stream，对向量的两个独立区间执行拷贝和加法，最终同步并校验结果。

在已安装 CUDA Toolkit、NVIDIA 驱动的 Linux 环境中执行：

```bash
cd examples
nvcc -O2 -std=c++17 context_stream_demo.cu -lcuda -o context_stream_demo
./context_stream_demo
```

关注两个现象：一是 Runtime 使用的当前 Context 与本进程保留的 Primary Context 相同；二是有两条 Stream，也仍然只是在同一个 Context 中组织工作。句柄数值只在当前进程中有意义，不能跨进程比较来证明共享。

这个例子验证归属、顺序与结果正确性。是否实际重叠，需要另用 Nsight Systems 等工具看时间线；小向量示例本身不能用于证明吞吐收益。

<a id="isolation"></a>

## 四、为什么多进程访问还不是完整的资源共享

### 4.1 GPU 已经支持共享，缺的是哪一层

“GPU 不支持共享”是一个不准确的起点。GPU 有虚拟地址空间、内存保护、调度与多进程支持，也有 MPS、MIG、vGPU 等方案。真正困难的是：不同需求需要不同层次的约束，而这些约束并不自动一起出现。[MPS][S04]、[MIG][S11]

| 层次 | 希望获得的能力 | 常见误判 |
| --- | --- | --- |
| 可见性与访问 | 程序只能打开获准使用的设备 | 环境变量隐藏设备不等于安全边界 |
| 地址空间保护 | 不能直接访问邻居的私有地址 | 地址保护不等于显存容量配额 |
| 容量限制 | 最多申请约定的显存 | 分配成功不代表带宽有保证 |
| 执行限制 | 不能长期独占执行资源 | 平均限速不等于固定 SM 或低尾延迟 |
| 性能隔离 | 邻居变化时仍能保持服务指标 | 不同 SM 仍可能共享外围资源 |
| 故障隔离 | 一个工作负载出错时缩小影响范围 | 普通分配 OOM 与致命设备故障不同 |
| 调度与生命周期 | 份额能申请、放置、回收、监测 | 调度器记账不等于运行时强制执行 |

![GPU 共享需要分别控制的能力](assets/10-sharing-isolation-layers.png)

*图：访问资格、使用额度和邻居影响是不同的验收问题。箭头表示阅读与分析顺序，不表示具备前一项就会自动获得后一项。*

`CUDA_VISIBLE_DEVICES` 主要改变 CUDA 的设备可见范围与枚举顺序。真正的容器设备访问还涉及设备节点、运行时和权限。即使程序只看到一张卡，它也不会因此自动获得 10 GiB 显存上限。[CUDA 环境变量][S27]

### 4.2 为什么不能照搬“CPU 配额 + 内存配额”

CPU 应用通常把主要执行单位交给操作系统线程调度，系统内存也有成熟的页级控制与回收路径。GPU 应用则一次性提交大量异步工作；一个 Kernel 的执行时长、资源占用与可抢占粒度，取决于架构、驱动和工作本身。

GPU 不是完全无法抢占，但不能因此把“暂停 Host 线程”“停止下一次提交”和“立即中断已经执行的 Kernel”视为等价。一个用户态库可以在下一次 `cuLaunchKernel` 前睡眠，却不一定能让已经开始执行的长 Kernel 按租户时间片立即停下。

显存同样有上下文状态、普通分配、框架缓存池、异步内存池、图相关分配和托管内存等不同生命周期。只限制一个常见分配 API，可能漏掉其他入口。硬件与驱动层支持、API 拦截层控制和框架自律，需要分别判断。[内存管理 API][S28]、[HAMi 分配实现][H02]

### 4.3 OOM、性能干扰和设备故障要分开讨论

如果某次普通显存分配超过可用容量，CUDA 通常返回内存不足错误；应用可能报错退出，但这不等于 GPU 必然重置、邻居必然崩溃。邻居也可能因为剩余容量变少而在后续分配中失败，这是容量争用的传播。

非法访问、GPU hang、致命硬件错误等则属于不同故障类型，影响范围与架构、驱动、MPS 模式及硬件分区有关。讨论“故障隔离”时，必须写出故障类别，不能只写“互不影响”。[MPS 错误处理][S10]、[MIG 约束][S14]

回到 A、B、C 的案例：如果 A 有严格在线延迟要求，而 C 会执行很长的 Kernel，那么“二者都能打开设备”并不是足够的共享方案。我们还要决定 C 的容量如何封顶、提交如何节流，以及 A 需要多强的资源隔离。

<a id="native"></a>

## 五、原生机制：时间复用、MPS、Green Contexts、MIG 与 vGPU

### 5.1 时间复用：先让更多任务获得使用资格

普通多进程访问本来就会触发设备计算工作的时间复用。Kubernetes 中常说的 NVIDIA **time-slicing**，在此基础上主要增加了一个编排能力：Device Plugin 把物理设备公布成多个可申请的逻辑副本，让多个 Pod 都能拿到同一张卡。[GPU Operator 共享文档][S15]

例如，一张卡公布 4 个 replicas，调度器就可以接纳 4 份单副本申请。这里的“4”表示可分配入口的数量，**不代表创建了 4 个固定显存分区，也不承诺每个 Pod 恰好得到 25% 性能**。一个任务仍可能长期占用大量显存。

这种方案部署简单，适合可容忍抖动的开发任务或轻量工作负载。但需要控制接纳数量、内存峰值和故障影响范围。申请 2 个 replica 也不能自然解释为“执行速度翻倍”；插件可以配置拒绝大于 1 的共享设备申请，避免这种歧义。[time-slicing 配置与限制][S15]

### 5.2 MPS 为什么可以改善多进程并发

MPS 是 Multi-Process Service。它通过 CUDA 驱动及 MPS 服务，让多个客户端的工作有机会并发使用 GPU 的执行资源，而不只是让不同进程轮流获得整卡时间片。

假设 A 的 Kernel 规模较小，单独运行时只占用部分 SM；B 也有类似特征。MPS 可能让二者的 Kernel 重叠，利用原本闲置的执行资源。如果 A 已经耗尽计算或带宽，加入 B 可能只是增加竞争，MPS 不会创造新的物理能力。[何时适合 MPS][S05]

不要把现代 MPS 画成“所有进程把每个 Kernel 先发给一个中心服务进程，由它逐次代理执行”。从 Volta 这一代开始，客户端拥有各自的 GPU 地址空间，并直接向 GPU 提交工作；MPS server 协调并发执行所需的共享资源，尽量不进入关键执行路径。旧架构的共享地址空间描述不能直接套到现代 GPU。[MPS 客户端/服务端架构][S04]

![普通 Context 时间复用与 MPS 并发机会](assets/11-timeslicing-vs-mps.png)

*图：纵向表示可用计算资源，横向表示时间。MPS 允许合适的工作重叠，图中不承诺固定 SM 归属、运行时长或性能提升倍率。*

### 5.3 MPS 动态资源限制：限制上限，不承诺独占

经典配置中常见：

```bash
CUDA_MPS_ACTIVE_THREAD_PERCENTAGE=50 ./your_cuda_program
```

它限制客户端可以使用的活动线程资源比例，并会影响可见的执行资源属性。它不是“把卡上编号前一半的 SM 永久交给这个进程”的通用承诺，也不是固定的 50% FLOPS、50% HBM 带宽或 50% 运行时间。

不同配置入口、硬件粒度和执行亲和性接口还有不同约束。实际值可能按硬件支持粒度取整。若两个任务都被限制为 50%，仍要测带宽竞争和端到端延迟，不能只相加百分比就推出性能隔离。[MPS 执行资源供应][S05]

MPS 也有设备显存分配限制，例如 `CUDA_MPS_PINNED_DEVICE_MEM_LIMIT`。这个名字中的 pinned device memory 指相关设备内存控制，不能误解成 CPU 侧页锁定内存配额。传统限制作用于客户端进程；容器内多个进程的总额，仍需要额外核对与管理。[MPS 环境变量][S29]

### 5.4 MPS 静态 SM 分区：要与旧式百分比区分

CUDA 13.1 起，MPS 增加了静态 SM 分区能力，面向 Ampere 及更新架构上的受支持平台。管理员先建立固定的 SM 资源分区，客户端再选择相应分区；其资源语义与动态 active-thread 限制不同。[MPS 静态分区][S05]、[分区选择变量][S29]

固定 SM 集合使计算资源的归属更明确，也可能降低计算侧相互干扰。但是它没有顺带给每个分区建立 MIG GI 那样的独立显存和完整内存数据通路。两个静态计算分区仍可能争用带宽、缓存或整卡外层资源。

故障语义也要按版本写：当前文档说明 r610 起，静态 SM 分区可以隔离部分由 SM 触发的故障；这不应扩写成“所有错误都被隔离”，更不能用来推断动态 MPS 或所有旧环境。[MPS 常见任务与错误隔离][S10]

![MPS 动态限制与静态 SM 分区的资源语义](assets/12-mps-dynamic-static.png)

*图：左侧 A/B 标记仅表示某一时刻的可能调度，右侧才表示固定资源集合。两种模式分别示意，不表示它们正在同一张卡上以图中布局同时运行。*

### 5.5 新版 MPS 与 cgroup 显存控制

截至本文核对日期，r620 文档已经提供显式选择的 MPS v3 接口，包括命名 server、namespace 以及加权时间复用等能力。因此，“MPS 只有一组经典环境变量”的说法已经不完整。[MPS v3 接口][S30]

其中新的显存分区要求 CUDA 13.4+、Linux cgroup v2 和非 MIG 设备。支持条件满足时，驱动可按 cgroup 记账并设置容量阈值：硬上限会在超额分配时返回 OOM；软阈值表示借用和受保护额度的关系，越过它不会立即杀死客户端，实际内存压力才可能触发 MPS 的回收或驱逐处理。[MPS v3 显存分区][S09]

这与纯用户态拦截不同，也说明“GPU 永远没有 cgroup 风格显存控制”不能作为没有版本限定的结论。部署时仍需核对内核后端、cgroup 层级、UVM 等限制，不能把新文档中的能力当作所有现有集群的默认配置。

### 5.6 Green Contexts：应用自己划分执行资源

Green Contexts 面向应用内部的资源划分：程序可以为不同工作安排受约束的 SM 和工作队列资源，再把相应工作提交进去。它的 Driver API 自 CUDA 12.4 提供，Runtime API 自 CUDA 13.1 提供。[Green Contexts 文档][S06]、[官方讲解][S07]

例如，一个进程同时承载低延迟任务和后台任务，希望把它们的计算资源安排得更明确，Green Contexts 就值得研究。它需要应用或运行时主动使用相关 API；不能仅靠 Kubernetes 把进程拆成两个 Pod，就自动获得这种应用内安排。

它也不是 MIG 显存分区。对 SM 资源的划分不等于独立显存，也不意味着不同工作无条件并发或完全没有干扰。把它放在 MPS 与 MIG 之间理解更合适：它提供另一种执行资源控制入口，使用者和控制范围不同。

![Green Contexts 在单进程内安排执行资源](assets/13-green-contexts.png)

*图：应用通过 API 安排执行资源集合；图中资源集合的大小只是示意，共享显存与外围资源仍需要单独分析。*

### 5.7 MIG：把计算和显存数据通路一起划出边界

MIG 是 Multi-Instance GPU。在支持它的 GPU 上，可以按受支持的 profile，把设备资源组织成多个实例。理解 MIG 最重要的是区分 **GI** 和 **CI**。[MIG 概念][S12]

**GPU Instance（GI）**包含一组计算资源及对应的显存资源。不同 GI 获得分配给各自的缓存、内存控制器与 DRAM 访问资源，这是 MIG 能比普通进程共享提供更强内存性能隔离的关键。

**Compute Instance（CI）**是在某个 GI 内进一步划分计算资源。一个 GI 可以有一个 CI，也可以在受支持配置下拥有多个 CI。**同一个 GI 内的多个 CI 仍共享该 GI 的显存和相关引擎，不能按“每个 CI 都有独立显存”理解。**

![MIG 的 GI 与 CI 边界](assets/03-mig-gi-ci.png)

*图 3：资源包含关系示意。SM 方块数量不代表具体型号的真实比例；同一 GI 内的共享与不同 GI 之间的划分必须区别看待。*

回到 A、B、C 的案例：如果希望 A 的显存带宽与容量更可预测，可以把 A 放进一个合适的 GI；B、C 放到其他 GI 或剩余资源中。如果只是在同一个 GI 内拆 CI，计算资源的归属更明确了，但显存竞争并没有因此全部消失。

### 5.8 MIG 的粒度、弹性与适用设备

MIG profile 是离散配置，不是任意输入一个显存数值就能切出对应分区。计算切片与显存切片也不一定同比例；某型号可行的组合不能直接迁移到另一型号。平台会遇到这样的碎片：总剩余资源看似足够，但剩下的 profile 组合无法满足新任务。[MIG profile 与配置][S12]

支持范围同样需要看具体 SKU。当前支持表已覆盖 A100、A30、Hopper、多种 Blackwell 产品和部分 RTX PRO 型号；不能只列 A100/H100，也不能假设所有 Ampere、GeForce 或所有型号都支持 7 个实例。[支持设备与最大实例数][S13]

还要区分三个动作：启用 MIG 模式、创建/销毁实例、给正在运行的应用调整资源。它们不是同一个操作。部分动作可能要求设备空闲或重置；调度系统所谓“动态 MIG”，也不自动代表运行中的 CUDA 进程可以无感扩缩显存与 SM。[部署约束][S14]

MIG 内通信能力还与驱动和库版本相关。当前文档已不支持笼统的“MIG 完全不能 P2P”说法；P2P、CUDA IPC、跨物理卡通信和 NCCL 要分别查兼容矩阵。GI/CI 的关系也会影响结果。[MIG 通信与部署限制][S14]

### 5.9 NVIDIA vGPU 与历史上的 vCUDA

**NVIDIA vGPU**主要面向虚拟机中的 GPU 设备虚拟化。它涉及宿主机与客户机驱动、hypervisor、设备 profile、帧缓冲容量以及许可证等兼容条件；实现可基于时间复用，也可基于 MIG，并存在受支持的组合模式。[MIG-backed vGPU][S16]

因此，NVIDIA vGPU、MIG 和 HAMi 软件 vGPU 不是三个同层级、互斥的名词。MIG 是硬件资源划分机制，NVIDIA vGPU 是虚拟机设备交付体系，HAMi 本地 vGPU 则主要在容器进程中通过软件控制资源使用。

**vCUDA**不是一个与 MIG 对称、含义统一的 NVIDIA 原生机制名称。例如 TKEStack 的 vcuda-controller/gpu-manager 用 CUDA 包装与节点组件实现虚拟 GPU；其公开 README 的 CUDA 支持边界停留在较旧版本。它适合帮助理解历史方案，不能未经验证就当作现代 CUDA 环境的兼容方案。[vcuda-controller][C08]、[gpu-manager][C09]

### 5.10 放在一起比较

| 机制 | 主要控制对象 | 显存容量 | 计算与性能隔离 | 使用入口 |
| --- | --- | --- | --- | --- |
| 普通多进程 / time-slicing | 访问资格、时间复用 | 默认竞争公共容量 | 无固定性能份额保证 | 进程或容器 |
| MPS 动态限制 | 多进程并发、执行资源上限 | 可配客户端限制，语义依版本 | 上限不等于独占 SM，带宽仍可能竞争 | 驱动与 MPS |
| MPS 静态 SM 分区 | 固定计算资源集合 | 另行控制 | 计算边界更明确，外围资源仍共享 | 支持的较新 CUDA/MPS |
| Green Contexts | 应用内 SM / 工作队列 | 不提供 MIG 式显存分区 | 由应用安排执行资源 | 应用或运行时 API |
| MIG GI | 计算及显存数据通路 | 按 profile 划分 | 提供较强资源隔离，仍有整卡共同依赖 | GPU/驱动及编排组件 |
| NVIDIA vGPU | VM 中的逻辑设备 | 按 vGPU profile | 取决于 time-sliced / MIG-backed 模式 | 虚拟化平台 |

这张表描述机制，不是性能排名。A 的延迟目标、B 的显存大小和 C 的 Kernel 特征不同，最合适的组合也会不同。

<a id="hami"></a>

## 六、HAMi：从 API 拦截到资源配额

### 6.1 先确定我们正在分析哪一部分

HAMi 是异构设备管理项目，包含调度、设备分配、资源控制等组件。本章聚焦 **NVIDIA GPU 的本地 HAMi-core 软件共享路径**，不是把所有厂商后端都解释成 CUDA 拦截。MIG 后端和远程 GPU 模式也有不同执行路径。[HAMi-core 项目][C01]

实现分析固定到 HAMi-core 提交 **`1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03`（2026-11-17）**。这个代码快照用于解释实现，不代表它恰好就是 HAMi v2.11.0 Chart 打包的全部代码。部署时应另外固定 Chart、HAMi-core 镜像和 CUDA 版本。[固定源码入口][H01]、[HAMi v2.11.0][C04]

### 6.2 控制面决定“分给谁”，库决定“怎样执行限制”

![HAMi 的资源分配控制面与本地 CUDA 执行路径](assets/04-hami-paths.png)

*图 4：控制面负责分配与注入，库在进程内处理本地调用。图中省略了 API Server、Kubelet、容器运行时等中间组件。*

一个典型请求包含三类信息：需要几张物理卡、每张卡需要多少显存、希望申请多少算力份额。调度侧据此选择节点与卡，节点上的 Device Plugin 在容器创建阶段注入库文件和配置，应用启动后加载 `libvgpu.so`。[HAMi 架构与分配流程][C02]

本地模式中的 CUDA 关键路径是：

```text
应用或框架 → HAMi-core 包装函数 → 真实 CUDA 驱动 → 本地 GPU
```

每次 Kernel 启动不需要经过 Kubernetes 调度器，也不需要向中心 HAMi 服务发送 RPC。把“全局调度器每次审批一个 Kernel”当成本地 HAMi 的原理，会误判它的开销与故障依赖。

### 6.3 CUDA 劫持究竟劫持了什么

Linux 动态链接可以让预先加载的库参与符号解析。HAMi-core 提供与部分 CUDA/NVML 函数对应的包装实现，先做检查或修改返回视图，再调用真实驱动函数。

实际应用不一定通过普通动态符号绑定访问 CUDA。有些库用 `dlopen` / `dlsym` 加载驱动，也有代码通过 `cuGetProcAddress` 获取函数指针。因此，当前实现还处理这些符号查询路径，把命中 hook 表的函数导向包装函数。[符号派发实现][H01]、[CUDA 函数指针入口实现][H06]

核心结构可以抽象成：

```text
应用请求函数地址
  ├─ 命中 HAMi hook 表 → 返回包装函数地址
  └─ 未命中           → 返回真实库函数地址

调用包装函数
  → 读取所属设备与配额
  → 执行记账、检查或节流
  → 调用保存的真实驱动函数
```

这解释了“透明”的含义：许多应用可以在不修改业务源码的情况下受到控制。但透明不代表任意 CUDA API、任意 ABI、任意加载方式都天然兼容；当前源码明确列出需要处理的函数，而不是自动接管所有以 `cu` 或 `nvml` 开头的符号。

![HAMi 动态函数地址解析与包装调用](assets/14-hami-symbol-interception.png)

*图：先决定返回哪个函数地址，后续调用才进入对应路径。图中展示被覆盖入口的处理方式，不表示所有 CUDA/NVML 函数都会被拦截。*

### 6.4 显存限制：先预留配额，再分配，再处理失败

假设给 A 的额度是 4 GiB，当前已记账 3 GiB，A 又申请 2 GiB。包装层应在请求进入真实分配之前拒绝，返回 CUDA 内存不足错误。这里的“4 GiB”是一份软件控制的资源预算，不是提前在物理 HBM 中切出一段固定区域。

下面是说明逻辑的伪代码，**不是 HAMi 源码摘录**：

```text
allocate(bytes):
    在共享锁保护下：
        若 已使用或预留 + bytes > 配额：返回 OOM
        预留 bytes 的额度

    result, ptr = 调用真实驱动分配(bytes)
    若失败：撤销预留
    若成功：登记 ptr 对应的设备、大小与生命周期
    返回结果

free(ptr):
    调用真实释放逻辑
    在对应资源确实可回收时更新账本
```

关键是“检查并预留”需要构成不可被并发穿透的操作。如果两个进程都先读到剩余 1 GiB，再各自申请 800 MiB，只做无锁比较就可能同时放行。当前分配器通过共享记账与锁，在预留额度时完成检查；真实分配失败后还要回滚。[额度预留与普通分配][H03]、[多进程共享记账][H04]

![HAMi 共享显存账本的额度检查、预留与失败回滚](assets/15-hami-memory-accounting.png)

*图：共享锁应覆盖额度检查与预留，二者构成同一个临界操作；随后真实分配仍可能失败，此时要撤销预留。释放路径还需要按对应资源的生命周期另行处理。*

真实设备也可能先于软件额度耗尽：例如别的容器占用了容量、驱动存在额外开销，或剩余资源无法满足当前分配。软件额度只是上限，不是无条件兑现的物理容量保证。因此要区分“触发配额拒绝”和“真实驱动分配失败”两种 OOM。

在本章固定的源码中，普通分配最终仍调用真实 `cuMemAlloc_v2`。放大调度器公布的显存容量，不会单凭这个动作就把普通分配改成可换页的托管内存，也不会自动把它转发到其他 GPU。超售如何兑现，要继续检查实际分配后端与应用策略。[普通分配后端][H02]

### 6.5 为什么只拦截 cudaMalloc 不够

现代 CUDA 程序的分配路径比“申请一块、释放一块”复杂得多。[CUDA 内存管理 API][S28]

| 路径 | 容易出错的地方 | 资源控制需要处理什么 |
| --- | --- | --- |
| 普通设备分配 | 检查通过后驱动仍可能失败 | 预留、登记、失败回滚和释放 |
| 多进程 | 每个进程都把完整额度当成自己的额度 | 共享账本、进程归属和退出清理 |
| Stream-ordered 分配 | Host API 返回与设备实际使用/释放不同步 | 按异步生命周期核算，不能过早返还额度 |
| CUDA 内存池 | 应用释放对象后，池仍可能保留物理内存 | 区分逻辑对象使用量与池保留量 |
| VMM | 预留虚拟地址、建立物理内存和映射是不同动作 | 按物理资源记账，处理别名、导入和释放 |
| CUDA Graph | 图实例化、重放和图内内存有特殊生命周期 | 处理图相关资源的持有、准入与回收 |
| Context / 库隐含开销 | 非业务显式分配也可能占设备内存 | 留出余量并校验可观测和可记账范围 |

当前 HAMi-core 已有异步分配、VMM、图资源和 Context 相关处理，而非只包装 `cuMemAlloc`。但是，“存在包装函数”和“所有版本、所有组合路径均被完整控制”仍是两件事；应以具体版本的覆盖测试为准。[分配入口][H02]、[分配器][H03]、[图实现][H07]、[Context 实现][H05]

以框架缓存池为例：Python 对象被删除后，PyTorch 可能只是把显存交回进程内缓存池，没有立即归还驱动。应用看到的 tensor allocated 下降，不代表邻居已经可以分配同样多的物理显存。相反，如果账本在异步释放真正完成之前就返还额度，也可能造成实际占用高于预期。[PyTorch CUDA 内存管理][S31]

这也是为什么限制 4 GiB 的容器，不应把权重恰好装到 4 GiB：初始化、工作区、图捕获和后续峰值都可能需要额外空间。

### 6.6 查询虚拟化：让框架按配额规划，而不是按整卡规划

许多推理框架会先查询显存，再决定缓存或工作区大小。如果分配被限制为 4 GiB，但查询结果仍显示整卡有 80 GiB，框架可能反复制定无法完成的内存计划。

HAMi-core 因此也包装了相关 CUDA/NVML 查询入口，为应用提供与配额和记账相协调的资源视图。它与分配准入配合：前者帮助应用合理规划，后者处理实际超额请求。[显存查询与分配入口][H02]、[NVML 查询实现][H08]

不要把它描述成“所有工具都只能看到同一个虚拟值”。宿主机监控、容器内不同版本的 NVML、未经过包装的工具，以及不同查询 API，可能观察到不同层面的指标。验证时应同时看应用视图、HAMi 账本和宿主机物理占用，先明确每个指标的口径。

### 6.7 算力限制：控制提交速度，而不是凭空划出 SM

在本地软件共享路径中，HAMi-core 会在 Kernel 启动包装函数里加入控制。当前源码在真实 `cuLaunchKernel` 之前进入限制逻辑，根据 grid/block 规模估计工作提交代价，并结合采样得到的使用情况调节令牌预算；预算不足时等待，再继续提交。[Kernel 启动包装][H02]、[利用率反馈与令牌控制][H09]

可以把其思路概括为：

```text
后台观察利用情况 → 调整令牌补充与预算
前台准备提交 Kernel → 消耗令牌
令牌不足 → 等待 → 重试 → 交给真实 CUDA 驱动
```

这里的 Kernel 规模只是估算信号。相同线程数量可能执行极不相同的指令，也可能分别受计算、带宽或同步限制。因此，“gpucores: 25”不能直接解释成 25% 精确 FLOPS，更不能解释成独占四分之一 SM。

节流发生在提交边界，已经进入 GPU 的长 Kernel 不会因为包装函数随后休眠而立即停止。采样反馈也有时间窗口，所以它更接近使用约束与资源治理机制，而不是为每个请求提供严格实时保证。

![HAMi 利用率反馈与 Kernel 提交节流闭环](assets/16-hami-submit-feedback.png)

*图：反馈调节令牌预算，预算不足时等待下一次提交机会。等待环路位于 Host 提交路径，不表示能够立即停止 GPU 中已经执行的工作。*

此外，**是否始终强制限制，还取决于运行策略**。当前配置区分按竞争情况控制、始终限制和禁用限制等策略；实验必须记录所用版本及 `GPU_CORE_UTILIZATION_POLICY` 等实际配置，不能只看 Pod 中的百分比。[HAMi 配置][C10]、[策略解析源码][H04]

普通 Kernel 的包装行为也不能自动推导到所有执行入口。CUDA Graph 的内存记账与执行提交有专门路径；不能因为 `cuGraphLaunch` 被包装，就推断图内每个节点都接受与普通 `cuLaunchKernel` 完全相同的节流。[图执行包装][H07]

### 6.8 HAMi 与 MPS、MIG 可以怎样组合

HAMi-core 主要回答“这个应用最多申请多少内存、怎样限制工作提交”。MPS 主要回答“多个进程的工作怎样有机会并发执行”。二者控制的层次不同：**单独启用 HAMi-core，不会自动把普通独立 Context 变成 MPS 并发执行模型**。

MIG 则可以先建立硬件资源边界，再由上层系统管理实例。是否进一步在某个实例内共享，取决于具体插件、MPS 和驱动支持；不能把每一种组合都视为默认可用。例如新版 MPS v3 的 cgroup 显存分区明确不支持 MIG。[MPS 显存分区限制][S09]

组合方案的难点是避免两套机制各自假定拥有全部资源，或形成重复限速、重复记账。先说明谁选择设备、谁控制容量、谁控制执行，再讨论组合收益。

### 6.9 如何判断 HAMi 的能力边界

对于可控的容器镜像和常见 CUDA 工作负载，API 拦截可以在不更换 GPU 硬件的条件下实现实用的细粒度共享。但它依赖调用路径经过包装库，也依赖 API 覆盖与运行配置。

因此，不能仅凭一个 `LD_PRELOAD` 就把它认定为对任意不可信程序都成立的硬件安全边界。若应用能够绕开包装路径，软件约束就需要另外评估；设备访问控制、容器权限和租户信任模型仍然重要。[HAMi-core hook 实现][H01]

工程上最有价值的验收问题是：**正常路径能否限制，异步与图路径能否限制，多进程能否合计，异常退出后能否归还，邻居的业务指标能否保持。** 这些问题会在实验章节中逐一落地。

<a id="kubernetes"></a>

## 七、从单卡共享到 Kubernetes 资源池

### 7.1 Device Plugin 做了什么

传统 Kubernetes Device Plugin 负责把设备资源注册到 Kubelet。Kubelet 通过 `ListAndWatch` 获取设备清单与健康状态，节点再对外报告可分配资源。Pod 被放置到节点后，Kubelet 通过 `Allocate` 等接口准备设备访问，容器运行时据此注入设备、环境变量、挂载或 CDI 引用。[Device Plugin 文档][S32]

典型整卡请求如下：

```yaml
resources:
  limits:
    nvidia.com/gpu: 1
```

传统扩展资源以整数数量表达。默认调度模型中的这一个整数，不直接告诉调度器某张卡还剩多少显存，也不代表 Kubernetes 已经在驱动里建立了对应的显存配额。

Device Plugin 可以参与拓扑与设备选择，节点标签也可以表达型号，所以不能把它简化成“完全没有任何设备属性或拓扑能力”。限制在于基础调度接口不是一个天然具备卡内显存、算力份额和运行时约束的完整模型。[设备拓扑与分配接口][S32]

![Kubernetes 从设备分配到容器本地 GPU 执行的生命周期](assets/17-k8s-allocation-lifecycle.png)

*图：Device Plugin 向 Kubelet 返回分配结果，再由 Kubelet 与运行时完成容器创建和设备接入。图中省略 API Server 等中间组件；软件配额与库注入取决于具体后端，并非标准 Device Plugin 自动提供的隔离能力。*

### 7.2 HAMi 怎样补足细粒度资源描述

HAMi 的典型本地请求片段如下，需使用与实际安装版本匹配的资源名和插件配置：

```yaml
resources:
  limits:
    nvidia.com/gpu: 1
    nvidia.com/gpumem: 4096
    nvidia.com/gpucores: 25
```

含义是：申请一张物理 GPU 上的使用份额，每张申请 4096 MiB 显存与 25 的算力额度。这里的 `gpu: 1` 不是承诺独占整卡，也不是请求一个固定 MIG profile。对多卡请求，不能把多个逻辑副本当成来自同一物理卡的多个独立 GPU 来使用。[资源字段与虚拟 GPU 语义][C02]、[HAMi FAQ][C03]

在典型部署中，Webhook 处理相关 Pod，调度扩展读取节点上报的卡级资源信息，选择节点和物理卡，并保存分配结果；Device Plugin 在容器创建时传入所需库与额度配置。具体调度组件的接入方式可以因平台集成而不同。[HAMi 架构][C02]

无论采用哪种实现，完整生命周期都应包含：

```text
设备发现与健康检查
  → 资源申请与接纳
  → 选择节点、物理卡或实例
  → 预留并提交分配结果
  → 配置实际运行环境
  → 监测使用与故障
  → 退出、清理与归还
```

这是一张系统设计检查表，不表示所有步骤都由一个进程完成。它尤其强调：调度账本与运行时约束必须一致；修改应用环境变量，并不会自动修改调度器已经承诺给其他任务的资源。

### 7.3 Binpack 与 Spread 的取舍

Binpack 倾向于把任务放到较少的节点或设备上，释放完整空卡，通常有利于整卡任务和节能。Spread 倾向于分散负载，可能降低同卡争用，但也可能留下许多小碎片。[HAMi 配置与调度策略][C10]

两者都不是“越极端越好”。A 对尾延迟敏感，可能需要避开 C；B 流量稀疏，则适合与合适的邻居合并。若新任务需要同一 NVLink 域内多卡，调度还要同时考虑卡间拓扑、NUMA、整组可用性与队列公平，不能只看每张卡的剩余 MiB。

GPU 份额能被申请，解决的是资源表达；多卡任务一起启动、跨租户公平和队列优先级，仍需要相应调度策略。HAMi 与 Volcano、Kueue 等系统的集成，也应按各组件实际职责理解。[HAMi 集成说明][C03]

![Binpack 与 Spread 的容量放置对照](assets/18-binpack-spread.png)

*图：两侧使用相同的三个任务与相同的总容量，差别在于空闲资源的分布。每格只是简化容量单位，不表示一个 CUDA Context、一段固定时间片或一个真实 MIG profile。*

### 7.4 DRA 改变的是资源分配接口

DRA（Dynamic Resource Allocation）用 `ResourceSlice` 描述驱动提供的设备，用 `DeviceClass` 表达设备类别与筛选，用 `ResourceClaim` 组织工作负载的资源申请。相较传统整数扩展资源，它能把设备属性和分配关系更明确地纳入 Kubernetes API。[DRA 概念][S33]

版本上需要区分：DRA 核心在 Kubernetes 1.34 达到 GA；Consumable Capacity 在 1.36 为 Beta；1.37 又加入 fractional capacity range 的 Beta 能力。这意味着“整数资源是 Kubernetes 永久无法突破的上限”已经不成立。[1.34 说明][S23]、[当前特性状态][S18]、[1.37 更新][S19]

但是，**API 能表达份额，不等于驱动已执行对应隔离**。例如某驱动接收显存容量请求后，仍需要用软件限制、MPS、MIG 或其他机制兑现它。NVIDIA DRA Driver 的具体共享与动态 MIG gate，还必须单独看驱动版本和成熟度，不能用 Kubernetes 核心 GA 替代厂商实现状态。[NVIDIA DRA Driver][S20]

<a id="pooling"></a>

## 八、四种池化方式到底有什么不同

### 8.1 先看应用和 GPU 分别在哪里

![调度、服务、远程设备与存储层次四种池化](assets/05-pooling-boundaries.png)

*图 5：四种抽象可以组合。最后一种表示内存层次扩展，不表示 CPU 内存、远程内存和 HBM 拥有相同速度或可以自动互换。*

| 池化方式 | 分配单位 | 应用计算位置 | 是否把 CUDA 设备访问放到网络上 |
| --- | --- | --- | --- |
| 调度池化 | GPU、MIG 实例或软件份额 | 通常随设备落到 GPU 节点 | 通常不需要 |
| 服务池化 | 模型、请求、批次或 Token | 推理 Worker 在 GPU 节点 | 对调用方通常只暴露服务 API |
| 远程设备池化 | CUDA 会话、设备或远程资源份额 | 应用 CPU 进程可在另一台机器 | 是，或由更高层图执行协议替代 |
| 内存层次池化 | 页、块、张量、权重或 KV 状态 | 取决于应用与内存机制 | 可能需要，也可能只是本地 CPU offload |

### 8.2 调度池化：统一管理，执行仍然本地

这是最常见的一种 GPU 资源池。平台发现所有节点的设备，把它们放进统一账本，按任务要求选择节点、卡和份额，然后让 Pod 在设备所在节点运行。

应用进入运行阶段后，CUDA 仍访问本机驱动和本地 GPU。跨节点的是调度与管理信息，不是每一次 `cuLaunchKernel`。HAMi 本地模式、整卡调度以及 MIG 编排，都可以构成这种池化的一部分。[HAMi][C02]、[GPU Operator][S15]

它能缓解集群设备分配与卡内碎片，却不能自动让 CPU 节点上的任意进程使用远端显存。如果平台宣称“支持跨节点”，还应追问：是可以把任务调度到其他节点，还是应用进程不动而访问远端 GPU？

### 8.3 服务池化：统一的是工作，不一定是设备接口

假设 A、B 都是模型服务，调用方只需要发送文本并接收结果。此时可以把模型请求交给统一的推理服务系统，由后端 Worker 决定批处理、模型装载、路由和扩缩容。

调用路径是：

```text
客户端 → 推理服务 API → 路由与调度 → GPU Worker
```

这和远程 CUDA 很不一样：客户端根本不需要创建 CUDA Context，也不需要持有 GPU 指针。服务系统能根据模型语义做连续批处理、缓存复用和负载迁移；代价是它不透明支持任意 CUDA 程序。

在这个层次，池化单位甚至可以细到 Token。Aegaeon 研究用 Token 级调度和自动伸缩管理模型服务，重点是服务资源如何随需求调整，而非向任意 CPU 程序提供一个透明的远程设备。[Aegaeon，SOSP 2025][P05]

服务池化也没有消除状态成本。权重装载、KV Cache 迁移和模型冷启动，都可能影响请求何时真正可执行。一个已加载模型的空闲 Worker，与一张尚未装载该模型的空卡，不能简单视为等价资源。

### 8.4 远程设备池化：CPU 进程和 GPU 分离

远程 GPU 希望形成这样的路径：

```text
CPU 节点 A：应用 → 客户端 CUDA 代理
                           ⇅ 网络
GPU 节点 B：服务端执行器 → 真正驱动 → GPU
```

这时应用在 A 上运行，Context、设备指针、Stream、Event 和内存对象等设备端状态则需要由协议与 B 上的执行环境共同管理。返回给客户端的指针或句柄，不应被想象成可以在 A 上任意解引用的普通本地地址。

远程化不只是把函数名和参数打成一个 RPC。系统还要处理模块与 Kernel 参数、Host 指针数据、异步顺序、错误返回、对象生命周期以及客户端断连。新 API 或不同库的使用方式，也可能扩大兼容范围与测试成本。[Gleam 的远程 GPU 研究][P10]

![远程 CUDA 的网络调用与服务端状态映射](assets/19-remote-cuda-state.png)

*图：CPU 节点上的逻辑句柄需要与服务端设备对象及驱动状态对应。实线表示调用与结果路径，虚线表示映射关系；它不表示客户端能够直接解引用远端物理显存。*

### 8.5 为什么远程化容易受延迟影响

可以用一个粗略模型帮助定位瓶颈。这是分析模型，不是任何产品的性能预测公式：

```text
远程执行额外成本 ≈
    关键路径上串行往返的次数 × 网络往返延迟
  + 无法与计算重叠的数据传输时间
  + 编码、代理与状态管理开销
```

如果程序连续执行大量很短的 Kernel，又频繁同步，网络往返会暴露在关键路径上。若权重长期驻留服务端、提交可以批量发送、计算规模大且拷贝能重叠，远程开销可能更容易摊薄。

RDMA 能降低某些传输开销，但不会自动消除 API 往返、序列化、同步与状态管理。CUDA Graph、调用缓存和批量提交也只能在兼容的路径上发挥作用，不能用一个网络带宽数字推导所有工作负载的性能。[Gleam][P10]、[Prism][P06]

还有一种更有针对性的路线：不透明转发任意 CUDA API，而是分析计算图，把适合的算子留在 CPU 或 GPU，再优化跨边界传输。Prism 针对推荐模型推理研究 CPU/GPU 解耦与图级优化，属于这种方向。它的能力范围不能扩写成“任意 CUDA 应用无改动远程运行”。[Prism，NSDI 2025][P06]

### 8.6 HAMi 的远程模式要与本地拦截分开看

HAMi v2.11.0 已引入 Lupine 远程 CUDA 集成：应用可以在 CPU-only 节点运行，由客户端库把调用发送到 GPU Server。分配过程需要同时确定客户端位置和服务端资源；这不是第六章“包装后继续调用本地驱动”的同一条路径。[发行记录][C04]、[远程模式实践][C05]

当前公开实践明确说明：**一个工作负载预留整个 GPU Server，端点暴露该服务器的全部 GPU；设置更小的显存配额，不会把剩余服务器容量释放给另一个工作负载。** 因此，“支持远程 GPU”与“支持远程细粒度多租户超售”必须分别验收。[当前限制][C05]

### 8.7 内存层次池化：扩容的是哪一层

内存池化最容易把不同机制混在一起。至少要区分下面几件事：

| 机制 | 实际发生的事情 | 不能据此推断的结论 |
| --- | --- | --- |
| 框架或 CUDA 分配器内存池 | 缓存、复用本进程已获得的内存 | 不是跨进程统一显存资源池 |
| 逻辑容量超售 | 调度器承诺量超过物理容量 | 不会自动产生换页和额外 HBM |
| Unified Memory | 由系统管理可访问性、驻留与迁移，能力随平台而异 | 不是所有 `cudaMalloc` 自动得到相同超分能力 |
| CPU offload | 应用把权重、KV 或中间状态放到 Host，按需搬运 | 不能当作与 HBM 同速的本地显存 |
| 其他 GPU 或远程内存 | 通过互连或网络访问、复制或分层放置 | 不能把总容量当成完全等价的单卡容量 |

UVM 可以为某些平台提供更灵活的地址和驻留管理，但其行为与操作系统、GPU、一致性互连和分配类型密切相关。访问慢层发生在关键路径时，容量扩展可能伴随明显延迟；来回迁移还可能形成抖动。[Unified Memory][S17]

同样，NVLink 支持 GPU 间高速通信，并不意味着多卡自动变成一块平坦且等速的 HBM。TP、PP、显式张量分片、远程访问或缓存管理仍需要安排数据放在哪里、何时通信。

因此，看到“显存超分 2 倍”，需要追问：只是放宽调度账本，还是允许延迟分配？物理容量真的不足时，是拒绝、排队、CPU 换出、远程存储，还是由应用自行处理？这些答案比倍率本身更有解释力。

![分配器内存池、逻辑超售与内存层次扩展的区别](assets/20-memory-pooling-layers.png)

*图：左侧改变分配复用方式，中间改变资源承诺，右侧改变数据驻留与访问层次。中间的容量对应关系不是数据搬运通路；右侧也不表示所有普通分配都会自动获得 UVM 或远程存储支持。*

<a id="llm"></a>

## 九、把这些机制放回 LLM 推理场景

### 9.1 LLM 的显存不只有模型权重

对一个推理 Worker，可以先建立下面的容量账本：

```text
设备内存峰值 ≈
    模型权重
  + KV Cache
  + 激活与算子工作区
  + CUDA Graph / 内存池等保留空间
  + Context、通信库和其他运行时开销
```

这是规划用分解，不是精确相加公式；有些生命周期会重叠，有些空间会复用。应通过实际峰值校准，避免重复计算。

KV Cache 尤其重要。对典型注意力结构，在不考虑分块、对齐、共享前缀及分布式切分的简化模型中，每个序列的 KV 容量大致随下面这些量增长：

```text
KV 字节数 ≈ 2 × 层数 × 已缓存 Token 数
             × KV Head 数 × Head 维度 × 每元素字节数
```

开头的 2 来自 Key 和 Value。GQA/MQA、KV 量化、前缀复用、滑动窗口等都会改变实际占用；在 TP 等并行方案中，还需要按具体实现分析每卡是否分片或复制。这个式子的用途是提醒读者：**并发与上下文长度变化，会把一个“低算力需求”的服务推成高显存需求服务。**[vLLM 内存与 KV 配置][S22]

![LLM Worker 的显存组成及 KV Cache 随负载变化](assets/21-llm-memory-budget.png)

*图：左侧是容量规划项，包含余量；右侧仅展示在其他条件相近时 KV 需求随上下文与并发增大的趋势。层高不是推荐配额或实测比例，Graph、内存池与工作区之间还可能存在复用，记账时需避免重复计算。*

### 9.2 先判断是请求级并发不足，还是模型级碎片

如果许多请求使用同一个模型，为每个请求启动一个独立进程，往往会重复 Context、权重和缓存。此时应先研究推理引擎的连续批处理与并发调度，让一个 Worker 有效承载多个请求，再判断是否需要多个进程共享卡。

如果 A、B 是不同模型，或者需要不同部署生命周期，单 Worker 的请求批处理就不能直接替代模型之间的资源共享。平台可以用 HAMi、MPS、MIG 等安排它们，也可以在模型服务层管理装载、路由与伸缩。[vLLM 调度配置][S22]、[Aegaeon][P05]

这两类问题的优化入口不同：前者首先改进一个模型内部的执行组织，后者需要解决多个模型如何共存。把它们都称为“提高 batch size”，会遗漏显存常驻与生命周期问题。

### 9.3 Prefill 与 Decode 为什么会干扰

Prefill 通常处理整段输入，Decode 则反复生成后续 Token。两者的矩阵规模、内存访问和延迟敏感性不同；实际瓶颈还受 batch、模型、量化、上下文长度和硬件影响，不能把它们永远固定成“计算密集”和“带宽密集”两个标签。

假设 A 正在为在线请求 Decode，C 突然执行较长的计算工作。A 的每 Token 延迟可能上升。反过来，两个都频繁读取大权重或 KV 的任务，即使计算资源配额没有超额，也可能因 HBM 竞争而变慢。Orion 等工作研究更细粒度的干扰感知调度，正是因为进程级平均份额不足以描述这类现象。[Orion，EuroSys 2024][P01]

Prefill/Decode 分离可以把阶段放在不同 Worker 上，但必须移动或同步 KV 状态，并安排通信与请求接续。它属于推理架构设计，不能用一个 GPU 共享开关代替。

![共享邻居可能增加在线 Decode 的等待与延迟](assets/22-prefill-decode-interference.png)

*图：示意邻居工作可能拉大在线请求的 Token 间隔；具体重叠、等待与抢占取决于共享机制。方块宽度与空隙不代表固定 Kernel 耗时或实测性能比例，也不能据此计算速度变化。*

### 9.4 框架自己的显存比例不是平台隔离

例如，vLLM 的 `gpu_memory_utilization` 是实例自身的内存规划参数，不是由它替其他进程建立的设备容量边界。同一张卡上启动多个实例时，不能只设置几个比例相加为 1，就推导出它们在所有初始化与峰值阶段都不会冲突。[参数语义][S22]

更稳妥的顺序是：先明确平台分配的设备或容量边界，再为框架权重、KV 和峰值开销留出空间。若存在查询视图虚拟化，还要实测框架究竟根据什么容量制定计划。

### 9.5 为 A、B、C 构造一个可验证方案

可以先这样提出假设，而不是直接宣布最优组合：

| 工作负载 | 首要约束 | 候选安排 | 需要验证 |
| --- | --- | --- | --- |
| A：严格在线服务 | TTFT、TPOT 与 P99 | 独占或合适的 MIG GI；也可测试静态计算分区 | 加入邻居后的 SLO、带宽与整卡共同影响 |
| B：低流量小模型 | 显存常驻与突发请求 | 软件份额，或进入模型服务池 | 冷启动、突发时资源能否及时获得 |
| C：离线任务 | 总完成时间与成本 | 低优先级共享、排队或利用空闲时段 | 是否干扰 A，以及暂停、恢复的实际粒度 |

如果换成合作型、小 Kernel 的多进程任务，MPS 可能值得优先测试；如果换成 CPU/GPU 配比失衡，远程解耦才进入候选；如果只是大量模型缺少流量，服务池化可能比透明远程 CUDA 更直接。这些是按问题筛选方案的起点，收益仍要由实验回答。

<a id="experiments"></a>

## 十、怎样做实验与技术选型

### 10.1 先固定环境与独占基线

每份结果至少记录 GPU SKU、显存容量、驱动、CUDA Runtime/Toolkit、框架、插件、共享模式、功率设置和流量模型。MIG 还应记录 GI/CI profile；MPS 记录动态或静态模式；HAMi 记录 core 版本与限制策略；远程模式记录链路、RTT 和客户端/服务端版本。

可以先执行只读命令，保存设备与驱动信息：

```bash
nvidia-smi -L
nvidia-smi --query-gpu=name,uuid,driver_version,memory.total --format=csv
nvcc --version
```

`nvidia-smi` 显示的 CUDA Version 主要表示驱动支持的 CUDA 版本能力，不等于当前程序实际链接的 Runtime，也不代表已经安装同版本 Toolkit。没有 `nvcc` 的运行时镜像，也可能正常运行 CUDA 程序。[nvidia-smi 版本说明][S21]

分别让 A、B、C 独占运行，采集预热后稳定期与初始化阶段的指标。然后固定同样的请求分布、上下文长度和输出长度，加入共享邻居。否则模型、缓存命中或请求长度的变化可能比共享机制本身影响更大。

### 10.2 建议的对照实验

| 实验 | 保持一致的条件 | 主要回答什么 |
| --- | --- | --- |
| 独占 vs 普通多进程 | 任务与请求轨迹 | 接纳共享带来多少排队和争用 |
| 普通多进程 vs MPS | 相同任务和数据 | Kernel 是否重叠，重叠是否带来有效吞吐 |
| MPS 动态 vs 静态 / Green Contexts | 尽量匹配可用计算资源 | 资源边界是否改善可预测性 |
| 软件配额 vs MIG | 明确容量与计算资源差异 | 内存和计算干扰分别受到何种控制 |
| HAMi 不同限制策略 | 相同 Pod 配额 | 百分比何时执行、突发和持续负载如何变化 |
| 本地 vs 远程 GPU | 相同模型、服务端卡与数据驻留 | 网络、同步与调用模式带来多少额外开销 |
| Binpack vs Spread | 相同任务到达序列与节点池 | 碎片、等待时间和 SLO 是否改善 |

注意“匹配资源”本身并不总能做到。一个 MIG profile 的 SM 与显存比例可能与软件配额不同；此时应该把差异写出来，而不是宣称完全公平的性能对比。[MPS/MIG 对比研究][P07]、[静态分区与 offload 研究][P09]

### 10.3 用小程序观察显存限制

本目录提供 [memory_probe.py](examples/memory_probe.py)，使用 Python 标准库调用 Linux CUDA Driver API，不依赖 PyTorch。它只按显式参数申请有限大小的一块设备内存，打印申请前后视图，等待指定时间后释放，不执行不断分配到 OOM 的循环。

```bash
# 先用小分配确认环境；从含有脚本的 examples 目录执行。
python3 memory_probe.py --mib 64 --hold-seconds 5
```

在已经安装 HAMi 并配置了容量限制的容器中，可以逐步做下面的检查：

1. 申请明显小于额度的内存，观察成功与查询视图。
2. 申请略大于额度的单块内存，观察是否返回 OOM，而不是获得超额容量。
3. 在同一个资源控制域内启动两个进程，检查是否按总额计账。
4. 让其中一个进程退出，再检查记账和物理占用是否恢复。
5. 对实际应用另测异步分配、VMM、Graph 和框架缓存池路径；普通分配探针不能替代这些覆盖测试。

例如，额度为 4096 MiB 时，`--mib 4608` 用于验证超额申请的拒绝；两个各申请 2304 MiB 的进程可以用于观察合计限制。额度内也可能因运行时开销或其他占用而失败，因此不要把“必须分配到恰好 4096 MiB”当作正确性判据。

脚本成功退出只证明该普通分配路径按预期完成。无论结果如何，都应把容器内查询、HAMi 记录与宿主机占用一起保存，才能区分视图变化、配额拒绝和真实物理不足。

### 10.4 一个经典 MPS 实验入口

下面使用经典控制接口，在单用户的 Linux 实验环境中启动 MPS。设备 0 是宿主机待测卡；客户端不重复传入宿主机设备序号，避免服务端设备重映射造成混淆。[MPS 环境与设备选择][S29]

```bash
export CUDA_MPS_PIPE_DIRECTORY=/tmp/gpu-tutorial-mps
export CUDA_MPS_LOG_DIRECTORY=/tmp/gpu-tutorial-mps-log
mkdir -p "$CUDA_MPS_PIPE_DIRECTORY" "$CUDA_MPS_LOG_DIRECTORY"

CUDA_VISIBLE_DEVICES=0 nvidia-cuda-mps-control -d

# 沿用前面的 CUDA 示例，观察程序能否在 MPS 下正常完成。
env -u CUDA_VISIBLE_DEVICES CUDA_MPS_ACTIVE_THREAD_PERCENTAGE=50 \
    ./context_stream_demo

# 所有实验客户端退出后，关闭本次启动的控制服务。
printf 'quit\n' | nvidia-cuda-mps-control
```

这个程序太小，不适合直接比较 MPS 性能。性能实验需要持续负载，并结合时间线确认客户端确实接入 MPS、Kernel 是否重叠。若没有成功接入服务，普通 CUDA 程序也可能继续运行，所以“程序成功了”不是启用证明。[MPS 连接行为][S04]

较新的静态分区与 MPS v3 需要按对应版本的控制接口建立分区或 namespace；不要把本段经典命令解释成已经启用了这些新能力。[MPS v3][S30]

MIG 实验则先用 `nvidia-smi mig -lgip -i 0` 等只读命令查看待测设备支持的 profile，再在空闲实验卡上按官方步骤配置。启用模式、销毁实例或改变布局可能影响现有进程，应纳入实验资源安排，而不是直接套一组与型号无关的创建参数。[MIG 部署说明][S14]

### 10.5 用业务指标判断收益

硬件指标用于解释原因，业务指标用于决定是否值得部署：

| 指标 | 解释与注意事项 |
| --- | --- |
| TTFT | 首 Token 延迟，包含排队与 Prefill 等影响；报告分位数 |
| TPOT / ITL | 每输出 Token 时间或相邻 Token 延迟；明确计算口径 |
| 端到端 P95 / P99 | 检查共享邻居是否扩大尾延迟 |
| 吞吐 | 分清请求数、输入 Token 与输出 Token；同时报告成功率 |
| Goodput | 满足约定延迟、成功率等条件的有效完成速率 |
| 单位成本 | 计入 GPU、CPU、网络、冗余以及共享后的运行时间 |
| 碎片与等待 | 剩余多少无法满足任务的容量，任务排队多久 |

一个简单的比较方法是：在相同 SLO 下寻找能稳定承载的最大流量，再比较资源成本。不要在共享方案中降低成功率或放宽延迟要求，然后只用更高的原始 tokens/s 宣称收益。

对于功率、带宽和延迟波动，应保留持续时间线，而不只是平均值。2026 年的隔离与表征研究也提醒我们，资源划分效果会随工作负载和硬件条件变化。[边缘 GPU 隔离研究][P08]、[分区与系统级竞争][P09]

### 10.6 选型时从约束出发

| 你的首要问题 | 值得先验证的路线 | 不能省略的检查 |
| --- | --- | --- |
| 小任务多，希望快速增加接入密度 | time-slicing 或软件共享 | 容量峰值、失败率与尾延迟 |
| 合作型多进程各自跑不满 GPU | MPS | Kernel 互补性、带宽争用与资源限制语义 |
| 一个应用内安排关键与后台计算 | Green Contexts | API 接入、资源粒度与剩余共享资源 |
| 租户需要更强的资源隔离 | MIG；VM 再看 MIG-backed vGPU | SKU、GI/CI、profile、通信与重配成本 |
| 非 MIG 卡，需要灵活容量配额 | HAMi-core 等软件机制 | 覆盖路径、多进程记账、信任边界与 QoS |
| 集群有很多碎片和放置冲突 | 细粒度调度及 DRA 演进 | 调度份额是否有运行时执行机制 |
| CPU/GPU 节点配比失衡 | 远程 CUDA 或图级解耦 | 网络关键路径、兼容与服务端分配粒度 |
| 模型多且流量稀疏 | 模型 / 请求 / Token 服务池 | 权重与 KV 状态、冷启动和 SLO |
| 模型或 KV 超出 HBM | 分片、量化、offload 或内存分层 | 慢层访问量与每 Token 延迟 |

回到 A、B、C，合理的设计可能是不同层的组合：用服务系统聚合请求，用调度器选择设备，再用 MIG、MPS 或 HAMi 执行适合的资源约束。每一层都应该对应一个明确问题，并有一个可观测的验收指标。

<a id="references"></a>

## 十一、近期变化与参考资料

### 11.1 阅读旧教程时要修正的版本结论

| 常见旧说法 | 截至 2026-11-18 应怎样理解 | 参考 |
| --- | --- | --- |
| MPS 只能限制比例，永远不能划固定 SM | 区分动态限制与 CUDA 13.1 起的静态 SM 分区 | [MPS][S05] |
| GPU 没有 cgroup 风格显存约束 | 新 MPS v3 文档已有 CUDA 13.4+、cgroup v2、非 MIG 路径，仍有条件与限制 | [r620 显存分区][S09] |
| Green Contexts 只在 Driver API 中提供 | Driver API 自 12.4，Runtime API 自 13.1 | [Green Contexts][S06] |
| MIG 只有 A100/H100 能用，固定切成七份 | 支持与最大实例数按 SKU、profile 查看 | [支持表][S13] |
| 有 MIG 就完全没有干扰与安全问题 | 资源隔离、整卡共同依赖、故障类型与侧信道应分开 | [部署约束][S14]、[Security 2026][P11] |
| Kubernetes 只能以整数整卡描述设备 | 传统 Device Plugin 模型之外，DRA 已持续演进 | [DRA 特性][S18] |
| HAMi 只有本地 CUDA 拦截 | v2.11.0 已有 Lupine 远程集成，当前分配粒度仍有限制 | [发行记录][C04]、[实践][C05] |

这些是文档能力快照，不是安装承诺。`latest` / `stable` 文档会继续变化，复现实验应保存版本、配置与对应链接。

### 11.2 官方文档：按学习顺序读

| 主题 | 资料入口 | 重点 |
| --- | --- | --- |
| CUDA 基础 | [Programming Model][S01]、[Driver API][S02]、[Runtime 互操作][S34] | 从线程层次建立 Context 与资源归属概念 |
| Context 与异步 | [Primary Context][S25]、[Stream / Event][S24]、[IPC 概述][S26] | 同进程协作、异步完成、跨进程显式共享 |
| 内存与硬件 | [内存 API][S28]、[Unified Memory][S17]、[Blackwell][S03] | 容量、驻留与执行资源的区别 |
| MPS | [架构][S04]、[资源供应][S05]、[环境变量][S29] | 普通 Context 基线、动态和静态限制 |
| 新版 MPS | [r620 文档入口][S08]、[v3 接口][S30]、[显存分区][S09]、[常见任务][S10] | namespace、容量控制、版本和故障边界 |
| Green Contexts | [文档][S06]、[2026-10 官方技术文章][S07] | 应用内执行资源管理 |
| MIG | [概述][S11]、[GI/CI 概念][S12]、[支持设备][S13]、[部署限制][S14] | 先读实例层次，再查型号和通信支持 |
| 虚拟化与共享 | [MIG-backed vGPU][S16]、[GPU Operator time-slicing][S15] | VM 设备体系与容器准入共享 |
| Kubernetes | [Device Plugin][S32]、[DRA 概念][S33]、[DRA 特性][S18]、[厂商驱动][S20] | 分配接口与实际执行机制分开看 |
| Kubernetes 版本 | [1.34 GA][S23]、[1.37 更新][S19] | 核心 API 与附加能力成熟度 |
| 监测与框架 | [nvidia-smi][S21]、[CUDA 环境变量][S27]、[PyTorch 内存][S31]、[vLLM 参数][S22] | 指标口径、设备视图、缓存和实例规划 |

### 11.3 HAMi 源码阅读路线

下面的 H 系列链接都固定到同一个提交。建议按照“怎样进入包装函数 → 怎样检查容量 → 怎样限制提交 → 怎样处理复杂生命周期”的顺序读。

| 编号 | 文件 | 重点 |
| --- | --- | --- |
| H01 | [`src/libvgpu.c`][H01] | hook 表、符号解析、真实函数派发 |
| H06 | [`src/cuda/hook.c`][H06] | `cuGetProcAddress` 等动态函数入口 |
| H02 | [`src/cuda/memory.c`][H02] | 分配、查询与 Kernel 启动包装 |
| H03 | [`src/allocator/allocator.c`][H03] | 额度预留、分配器与回收 |
| H04 | [`src/multiprocess/multiprocess_memory_limit.c`][H04] | 共享使用量、进程状态、额度与策略 |
| H09 | [`src/multiprocess/multiprocess_utilization_watcher.c`][H09] | 观察利用率、调节预算、提交限速 |
| H07 | [`src/cuda/graph.c`][H07] | Graph 生命周期与相关资源处理 |
| H05 | [`src/cuda/context.c`][H05] | Context 路径及额外资源处理 |
| H08 | [`src/nvml/nvml_entry.c`][H08] | NVML 指标与资源查询视图 |

项目和社区资料还包括：[HAMi-core][C01]、[虚拟化设计][C02]、[FAQ][C03]、[配置][C10]、[v2.11.0 发行记录][C04]、[远程实践][C05]、[CNCF 项目进展][C06]，以及可用于对照调度共享语义的 [KAI-Scheduler 文档][C07]。硬件和 CUDA 版本结论优先与 NVIDIA 原始文档交叉核对。

历史路线可参考 [TKEStack vcuda-controller][C08] 和 [gpu-manager][C09]，但不要把其旧版兼容声明当成现代 CUDA 环境的部署依据。

### 11.4 近期论文：它们分别在解决哪一层的问题

| 论文 / 系统 | 年份与公开状态 | 与本文的连接 |
| --- | --- | --- |
| [Orion: Interference-aware, Fine-grained GPU Sharing for ML Applications][P01]；[代码][P01-code] | EuroSys 2024 | 算子级干扰与调度，解释平均份额为什么不够 |
| [ParvaGPU: Efficient Spatial GPU Sharing for Large-Scale DNN Inference in Cloud Environments][P02] | SC 2024 | MIG/MPS 组合与碎片治理 |
| [LithOS: An Operating System for Efficient Machine Learning on GPUs][P03]；[会议列表][P03-conf] | SOSP 2025 | 更细粒度执行调度与 Kernel atomization |
| [KRYPTON: Efficient Performance-Aware GPU Sharing with Compatibility and Isolation through Kernel Space Interception][P04] | USENIX ATC 2025 | 内核空间拦截，与用户态 API 包装对照 |
| [Aegaeon: Effective GPU Pooling for Concurrent LLM Serving on the Market][P05] | SOSP 2025 | Token 级服务池化与状态管理 |
| [Prism: GPU-Disaggregated Serving for Deep Learning Recommendation Models at Scale][P06] | NSDI 2025 | 图级资源解耦，不是任意 CUDA 透明转发 |
| [A comprehensive evaluation of spatial co-execution on GPUs using MPS and MIG technologies][P07] | The Journal of Supercomputing 2026 | 工作负载相关的吞吐、内存竞争与能耗 |
| [Performance Isolation for Inference Processes in Edge GPU Systems][P08] | IEEE Access 2026 | MPS/MIG/Green Contexts 的延迟可预测性 |
| [Taming GPU Underutilization via Static Partitioning and Fine-grained CPU Offloading][P09] | 2026 arXiv；页面标注将发表于 ISC 2026 | 资源比例、整卡功率竞争与 offload |
| [Gleam: Adaptive Network-Efficient CUDA API Remoting for Cross-Device GPU Sharing over LANs][P10] | 2026-07 arXiv 预印本 | 远程 API、网络开销与兼容性；未据此确认正式会议发表 |
| [Behind Bars: A Side-Channel Attack on NVIDIA MIG Cache Partitioning Using Memory Barriers][P11] | USENIX Security 2026 | 限定硬件分区的安全结论，区分资源隔离与侧信道 |

论文的优化对象、硬件、模型与基线不同，不宜直接把各论文的提升倍率排成统一产品榜单。本文借用的是问题定义与技术方向，未复现实验。

### 11.5 本目录文件

- [本文](README.md)：完整教程。
- [调研提纲](research-outline.md)：更早整理的资料地图与写作框架。
- [示例说明](examples/README.md)：CUDA Context/Stream 示例、显存探针及运行边界。
- [插图生成记录](assets/generation-prompts.md)：22 幅插图的索引、统一风格规范、提示词与校核要点。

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
[S24]: https://docs.nvidia.com/cuda/cuda-programming-guide/02-basics/asynchronous-execution.html
[S25]: https://docs.nvidia.com/cuda/cuda-driver-api/cuda_driver_api/group__CUDA__PRIMARY__CTX.html
[S26]: https://docs.nvidia.com/cuda/cuda-programming-guide/03-advanced/feature-survey.html
[S27]: https://docs.nvidia.com/cuda/cuda-programming-guide/05-appendices/environment-variables.html
[S28]: https://docs.nvidia.com/cuda/cuda-driver-api/cuda_driver_api/group__CUDA__MEM.html
[S29]: https://docs.nvidia.com/deploy/mps/620/appendix-environment-variables.html
[S30]: https://docs.nvidia.com/deploy/mps/620/mpsv3-interface.html
[S31]: https://docs.pytorch.org/docs/stable/notes/cuda#memory-management
[S32]: https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/device-plugins/
[S33]: https://kubernetes.io/docs/concepts/resource-management/dynamic-resource-allocation/
[S34]: https://docs.nvidia.com/cuda/cuda-runtime-api/cuda_runtime_api/group__CUDART__DRIVER.html
[C01]: https://github.com/Project-HAMi/HAMi-core
[C02]: https://project-hami.io/docs/core-concepts/gpu-virtualization
[C03]: https://project-hami.io/docs/faq
[C04]: https://github.com/Project-HAMi/HAMi/releases/tag/v2.11.0
[C05]: https://project-hami.io/blog/hami-v2-11-remote-gpu
[C06]: https://www.cncf.io/blog/2026/07/15/hami-becomes-a-cncf-incubating-project/
[C07]: https://github.com/kai-scheduler/KAI-Scheduler/blob/main/docs/gpu-sharing/README.md
[C08]: https://raw.githubusercontent.com/tkestack/vcuda-controller/master/README.md
[C09]: https://raw.githubusercontent.com/tkestack/gpu-manager/master/README.md
[C10]: https://project-hami.io/docs/userguide/configure
[H01]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/libvgpu.c
[H02]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/cuda/memory.c
[H03]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/allocator/allocator.c
[H04]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/multiprocess/multiprocess_memory_limit.c
[H05]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/cuda/context.c
[H06]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/cuda/hook.c
[H07]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/cuda/graph.c
[H08]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/nvml/nvml_entry.c
[H09]: https://github.com/Project-HAMi/HAMi-core/blob/1fc9ea59cf1f94e16a7ddf6f445e129d282e1d03/src/multiprocess/multiprocess_utilization_watcher.c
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
