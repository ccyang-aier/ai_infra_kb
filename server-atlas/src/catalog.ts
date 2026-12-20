export interface Machine {
  id: string
  brand: string
  model: string
  cpu: string
  dimms: number
  drives: number
  fans: number
  nic: string
  management: string
  gpu?: 'H100' | 'H200'
  source: string
  note: string
}

export const machines: Machine[] = [
  {
    id: 'r760',
    brand: 'Dell',
    model: 'PowerEdge R760',
    cpu: 'Intel Xeon',
    dimms: 32,
    drives: 8,
    fans: 6,
    nic: 'OCP 3.0',
    management: 'iDRAC9',
    source: 'https://i.dell.com/sites/csdocuments/Product_Docs/en/poweredge-r760-spec-sheet.pdf',
    note: '选取双路至强、8 盘位 NVMe 背板和 OCP 网卡的风冷配置。实际可选其他背板、加速卡和散热方案。',
  },
  {
    id: 'sr665',
    brand: 'Lenovo',
    model: 'ThinkSystem SR665 V3',
    cpu: 'AMD EPYC',
    dimms: 24,
    drives: 16,
    fans: 6,
    nic: 'OCP 3.0',
    management: 'XClarity Controller',
    source: 'https://lenovopress.lenovo.com/lp1608-thinksystem-sr665-v3-server',
    note: '以双路 EPYC 9004、24 条 RDIMM 和 16 块前置 NVMe 为例。不同背板、转接卡和控制器会改变可用盘位。',
  },
  {
    id: 'dgx',
    brand: 'NVIDIA',
    model: 'DGX H100',
    cpu: 'Intel Xeon 8480C',
    dimms: 32,
    drives: 8,
    fans: 12,
    nic: 'ConnectX-7',
    management: 'BMC',
    gpu: 'H100',
    source: 'https://docs.nvidia.com/dgx/dgxh100-user-guide/introduction-to-dgxh100.html',
    note: '展示 8 卡 DGX H100 的 GPU 托盘、主机层与前置风扇阵列。存储计数只含缓存盘，另有两块 M.2 系统盘。',
  },
  {
    id: 'as8125',
    brand: 'Supermicro',
    model: 'AS-8125GS-TNHR',
    cpu: 'AMD EPYC',
    dimms: 24,
    drives: 12,
    fans: 10,
    nic: 'PCIe 网卡',
    management: 'BMC',
    gpu: 'H200',
    source: 'https://www.supermicro.com/en/products/system/gpu/8u/as-8125gs-tnhr',
    note: '选取双路 EPYC 与 HGX H200 的组合，展示 12 块 NVMe 数据盘。未绘出 SATA 盘位与选配的额外 NVMe 盘位。',
  },
]

export const titleOf = (m: Machine) => m.brand + ' ' + m.model
export const typeOf = (m: Machine) => (m.gpu ? '智算服务器' : '通算服务器')
export const units = (m: Machine) => (m.gpu ? '8U' : '2U')
export const linkOf = (m: Machine) => (m.cpu.startsWith('AMD') ? 'xGMI' : 'UPI')
export const gpuSize = (m: Machine) => (m.gpu === 'H200' ? 141 : 80)
export const channelCount = (m: Machine) => (m.dimms === 24 ? 12 : 8)

export const titles = {
  cpu: '处理器',
  ram: '内存',
  disk: '存储',
  fan: '散热系统',
  board: '主板',
  pcie: 'PCIe 扩展',
  nic: '网络接口',
  psu: '电源模块',
  cable: '内部线缆',
  gpu: 'GPU 加速模组',
  nv: 'NVSwitch 互连',
}

export type Part = keyof typeof titles
export const allParts = Object.keys(titles) as Part[]
export function partsOf(m: Machine): Part[] {
  return m.gpu ? ['gpu', 'nv', ...allParts.slice(0, 9)] : allParts.slice(0, 9)
}
export function subtitles(m: Machine): Record<Part, string> {
  return {
    cpu: m.cpu + ' · ×2',
    ram: 'DDR5 DIMM · ×' + m.dimms,
    disk: 'NVMe SSD · ×' + m.drives,
    fan: (m.id === 'as8125' ? '高性能风扇' : '热插拔风扇') + ' · ×' + m.fans,
    board: 'System Board',
    pcie: 'PCIe 5.0',
    nic: m.nic,
    psu: '冗余电源 · ×' + (m.gpu ? 6 : 2),
    cable: '数据与供电',
    gpu: 'NVIDIA ' + m.gpu + ' · ×8',
    nv: 'NVLink 4 · ×4',
  }
}

export interface Lesson {
  intro: string
  specs: [string, string][]
  principle: [string, string]
  observe: string
  related: Part[]
  keywords: string
}

export function lesson(m: Machine, part: Part): Lesson {
  const link = linkOf(m)
  const channels = channelCount(m)
  const dgx = m.id === 'dgx'
  const hbm = gpuSize(m)
  const lessons: Record<Part, Lesson> = {
    cpu: {
      intro: '散热鳍片下方是两颗独立的处理器。每颗都有自己的核心、内存控制器和 PCIe 根端口。',
      specs: [
        ['处理器', m.cpu + ' × 2'],
        ['通道数', channels + ' 通道 / 路'],
        ['跨路互连', link],
      ],
      principle: [
        '为什么要关心 NUMA？',
        '线程访问本路内存时，只需经过本地内存控制器。访问另一路的内存时，请求还要经过 ' +
          link +
          '，延迟通常更高。系统可以把一个插槽继续划分成多个 NUMA 节点，节点数要以实际配置为准。',
      ],
      observe:
        '拆解后找到两组银色散热器与下方的处理器。切到互连拓扑，比较 CPU 0 访问两组内存的路径。Linux 上可用 numactl -H 核对节点距离。',
      related: ['ram', 'pcie', 'fan'],
      keywords: 'cpu numa socket 处理器 中央处理器 核心 至强 霄龙 UPI xGMI',
    },
    ram: {
      intro: '细长的内存条分布在处理器两侧。CPU 通过 DDR5 通道读写这些工作数据，断电后数据不会保留。',
      specs: [
        ['内存类型', 'DDR5 ECC RDIMM'],
        ['示例安装', m.dimms + ' 条'],
        ['每通道', m.dimms / 2 / channels + ' 条 DIMM'],
      ],
      principle: [
        '容量和带宽的区别',
        '每路有 ' +
          channels +
          ' 个内存通道。先均衡填满各通道，控制器才能并行传输更多数据。同一通道增加内存条能扩大容量，但会共享通道带宽，可用频率也可能下降。',
      ],
      observe: dgx
        ? '这台主机使用 32 条 DIMM，主机内存共 2 TB。GPU 上另有独立的 HBM，训练批次通常要从主机内存传到显存。'
        : '将两侧内存条与各自的 CPU 配对。线程迁移后，之前分配的页面可能仍在原节点，这时就会产生跨路访问。',
      related: ['cpu', 'board'],
      keywords: 'memory ram ddr5 ecc dimm 内存 NUMA 通道 带宽',
    },
    disk: {
      intro: '前置托架里的 SSD 通过背板连接主机。NVMe 定义如何提交和完成存储命令，本机的数据盘使用 PCIe 传输。',
      specs: [
        ['展示数量', m.drives + ' 块数据盘'],
        ['接口形态', '2.5 英寸'],
        ['传输协议', 'NVMe / PCIe'],
      ],
      principle: [
        '一次读取如何完成？',
        '应用发起读取，驱动把命令放入提交队列。控制器取出命令，从闪存读取数据，通过 DMA 写入内存缓冲区，再把完成记录写回队列。多队列有助于多个处理器核心并行提交请求。',
      ],
      observe: dgx
        ? '8 块 3.84 TB U.2 盘组成 RAID 0 缓存，任一盘故障都可能中断阵列。另有 2 块 1.92 TB M.2 盘组成 RAID 1 承载系统。'
        : '沿前面板向后看，托架先接入背板，再通过线缆连接主板或控制器。相同外形的盘位也可能只支持 SAS / SATA，需核对背板。',
      related: ['cable', 'pcie', 'ram'],
      keywords: 'disk ssd u.2 nvme 硬盘 存储 盘位 盘阵 RAID 背板',
    },
    fan: {
      intro: '高静压风扇将冷空气从前面板吸入，推过内存和散热鳍片，再从机箱后部排出。',
      specs: [
        ['示例配置', m.fans + ' 个风扇'],
        ['散热方式', '强制风冷'],
        ['风道方向', '前进后出'],
      ],
      principle: [
        '鳍片为什么这么密？',
        '金属底座从芯片吸收热量，鳍片增大了金属和空气的接触面积。鳍片越密，气流阻力也越大。管理控制器会结合温度与转速读数调整风扇输出。',
      ],
      observe:
        '从正面观察风扇排，再向上旋转，检查鳍片的长边是否顺着风道。空盘位通常需要挡板，否则空气可能绕过发热部件。',
      related: m.gpu ? ['gpu', 'cpu', 'psu'] : ['cpu', 'ram', 'psu'],
      keywords: 'fan 散热 气流 风扇 风道 温度 风冷',
    },
    board: {
      intro: '主板把处理器插座、内存槽、扩展接口和管理芯片连接在一起，同时承载高速信号和多路供电。',
      specs: [
        ['板载插座', '双路'],
        ['内存插槽', m.dimms + ' 个'],
        ['管理接口', m.management],
      ],
      principle: [
        '关机后为什么还能管理？',
        '接通待机电源时，BMC 可以独立于主机操作系统运行。它通过传感器读取风扇、温度和电源状态，通过带外管理口提供远程控制。',
      ],
      observe:
        '单独查看主板，辨认两组 CPU 插座、平行的 DIMM 插槽和后部扩展区。电源旁的稳压电路将输入电压转换成芯片需要的低电压。',
      related: ['pcie', 'cpu', 'psu'],
      keywords: 'motherboard system board 主板 bmc 管理 插座 PCB',
    },
    pcie: {
      intro: 'PCIe 将 CPU 的根端口连接到网卡、NVMe 等设备。转接板改变插槽方向，让扩展卡贴合有限的机架高度。',
      specs: [
        ['平台能力', 'PCIe 5.0'],
        ['每通道速率', '32 GT/s'],
        ['×16 单向', '约 63 GB/s¹'],
      ],
      principle: [
        '通道和交换芯片',
        '×16 代表 16 条通道并行工作。交换芯片可以把一个上行端口分给多个下行设备，它们同时传输时可能争用上行带宽。¹ 数值已扣除 128b/130b 编码开销，未扣协议包开销。',
      ],
      observe:
        '沿拓扑查找设备所属的处理器。在 Linux 中用 lspci -tv 查看桥接层级，使用 lspci -vv 对照 LnkCap 与 LnkSta，确认实际速率和宽度。',
      related: m.gpu ? ['gpu', 'nic', 'cpu'] : ['nic', 'disk', 'cpu'],
      keywords: 'PCIe pcie5 总线 扩展 插槽 转接卡 通道 riser root complex',
    },
    nic: {
      intro: dgx
        ? '集群网络负责节点间的训练通信。存储与带内管理使用另外的网卡，带外管理还有独立的 BMC 接口。'
        : '网卡在主机和外部网络之间收发数据。后部端口接入网线或光模块，内部通过 PCIe 与主机交换数据。',
      specs: dgx
        ? [
            ['集群适配器', '8 × ConnectX-7'],
            ['集群连接器', '4 × 双端口 OSFP'],
            ['单接口速率', '最高 400 Gb/s'],
          ]
        : [
            ['网卡形态', m.nic],
            ['主机接口', 'PCIe'],
            ['带外管理', m.management],
          ],
      principle: [
        '从网口到内存',
        '网卡根据队列规则把报文分流，通过 DMA 将数据写入主机内存。把处理中断的核心和缓冲区分配在网卡所在 NUMA 节点，通常可以减少跨路流量。',
      ],
      observe: m.gpu
        ? '支持 GPUDirect RDMA 的网卡可在合适的 PCIe 拓扑和驱动配置下直接访问显存。用 nvidia-smi topo -m 对照 GPU 与网卡的距离。'
        : '旋转到机箱后方观察网口。OCP 3.0 规定网卡的机械与电气接口，链路速率取决于网卡、介质和交换机的协商结果。',
      related: m.gpu ? ['pcie', 'gpu', 'nv'] : ['pcie', 'cpu', 'ram'],
      keywords: 'NIC 网络 网口 以太网 InfiniBand RDMA OSFP 网卡 OCP',
    },
    psu: {
      intro: '电源模块将输入电能转换为服务器内部所需的直流电，经配电板和主板稳压电路送到各个部件。',
      specs: [
        ['模块数量', m.gpu ? '6 个' : '2 个'],
        ['冗余示例', dgx ? '4 + 2' : m.gpu ? '3 + 3' : '1 + 1'],
        ['单模块', dgx ? '3,300 W' : m.gpu ? '3,000 W' : '依选型而定'],
      ],
      principle: [
        '额定功率可以直接相加吗？',
        '冗余配置需要预留故障容量。以 1 + 1 为例，两块电源可以同时分担负载，但失去其中一块后，剩余一块仍要能独立承担所需功率。',
      ],
      observe: dgx
        ? 'DGX H100 的整机最大功耗是 10.2 kW。六块电源的铭牌功率相加会高估整机正常功耗。'
        : '从机箱后方辨认独立的输入口和拔出锁扣。冗余能否覆盖一路供电中断，还要看电源是否分配在独立供电回路。',
      related: ['board', 'cable', 'fan'],
      keywords: '电源 供电 功耗 PSU 冗余 热插拔 配电',
    },
    cable: {
      intro: '内部线缆把前置背板、主板和供电组件连接起来。线束沿机箱边缘走线，给主风道留出空间。',
      specs: [
        ['数据路径', '背板 ↔ 主板'],
        ['供电路径', '配电板 → 负载'],
        ['图中范围', '代表性线束'],
      ],
      principle: [
        '走线为什么会影响性能？',
        '高速差分线需要控制阻抗和信号损耗。连接器、走线长度和过小的弯曲半径都会影响信号完整性。长链路有时需要 Retimer 恢复信号时序。',
      ],
      observe:
        '沿侧边找到接入背板的线束。拆解时看两端对应的位置，线束颜色在此仅用于区分路径，端口定义以厂商接线图为准。',
      related: ['disk', 'pcie', 'psu'],
      keywords: '线缆 连接 连线 走线 cable 背板 retimer',
    },
    gpu: {
      intro: '八块 SXM 加速模组安装在同一块 GPU 基板上。每块 GPU 有独立的计算单元和高带宽显存。',
      specs: [
        ['加速器', '8 × ' + m.gpu + ' SXM'],
        ['单卡显存', hbm + ' GB ' + (dgx ? 'HBM3' : 'HBM3e')],
        ['显存合计', (8 * hbm).toLocaleString('en-US') + ' GB'],
      ],
      principle: [
        '为什么不能直接用全部显存？',
        '各卡独立寻址自己的显存。总容量是物理容量的加和，单卡上的普通分配仍受本卡容量限制。张量并行将权重拆到多卡上，再通过集合通信交换中间结果。',
      ],
      observe:
        '单独查看时，散热器会向上移开。封装中央是计算芯片，两侧是 HBM 堆栈的示意位置。回到整机再拆解，可观察两排 GPU 之间的交换芯片。',
      related: ['nv', 'pcie', 'nic'],
      keywords: 'GPU SXM HBM 显存 张量 并行 加速卡 模组 HGX CUDA',
    },
    nv: {
      intro: '基板中央的四颗 NVSwitch 构成节点内的高速交换网络。八块 GPU 都能通过 NVLink 接入这组交换芯片。',
      specs: [
        ['交换芯片', '4 × NVSwitch'],
        ['互连代际', '第四代 NVLink'],
        ['单卡双向合计', '最高 900 GB/s'],
      ],
      principle: [
        '交换网络解决了什么？',
        '每块 GPU 通过多条链路接入交换网络，可与其他 GPU 通信。900 GB/s 是单卡全部 NVLink 的双向峰值总和，应用吞吐量还受通信模式和消息尺寸影响。',
      ],
      observe: '在互连拓扑中选择卡间通信，沿路径从 GPU 0 到 GPU 7。跨服务器通信还需要网卡和外部交换网络。',
      related: ['gpu', 'nic', 'pcie'],
      keywords: 'NVSwitch NVLink 拓扑 互连 交换芯片 NCCL 基板',
    },
  }
  return lessons[part]
}
