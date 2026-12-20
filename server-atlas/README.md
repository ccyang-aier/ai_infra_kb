# Server Atlas 服务器结构探索

面向 AI Infra 学习者的中文交互工作台。可在三维视图拆解整机，单独查看组件，追踪内存和 I/O 数据路径，或对照不同厂商的教学配置。

## 本地运行

建议使用 Node.js 24 和支持 WebGL 2 的浏览器。在仓库根目录执行以下命令。

```powershell
cd server-atlas
npm ci
npm run dev -- --host 127.0.0.1
```

打开终端打印的本地地址。运行 `npm test` 检查机型和讲解数据，运行 `npm run build` 完成类型检查及生产构建。可用 `npm run preview` 预览构建结果，或将 `dist/` 部署到静态 HTTP 服务。三维场景、字体及缩略图均从本地加载，查看原厂资料时需要访问外网。

## 试着这样学

1. 在 Dell R760 上点击「拆解整机」，找到两颗处理器及周围的 DIMM。点击散热器打开讲解，选择「单独查看」观察处理器封装。
2. 在「互连拓扑」中依次选择「本地访存」和「跨路访存」。切换至 SR665 V3，对照每路内存通道数与跨路互连。
3. 从左上角机型菜单选择 DGX H100。拆解后从上往下定位散热器、SXM 模组、交换基板和主机层。在「卡间通信」与「显存直连」之间切换，区分 NVLink 和 PCIe 的作用。
4. 旋转到背面，选择网络接口。使用「单独查看」观察端口。打开「机型对比」可跳转到不同配置及各自的原厂资料。

拖动旋转，滚轮或双指缩放。按 Ctrl / ⌘ + K 搜索组件、知识点和机型，用 Esc 退出当前详情或视图。标注随相机移动，窄屏下部分文字收为可点击的亮点。较短的屏幕可在目录或讲解区内滚动。

## 资料与建模边界

| 机型与资料 | 教学配置 | 说明 |
| --- | --- | --- |
| [Dell PowerEdge R760](https://i.dell.com/sites/csdocuments/Product_Docs/en/poweredge-r760-spec-sheet.pdf) | 双路 Xeon、32 条 DDR5、8 块 NVMe | 选取 2U 风冷和 OCP 3.0 网卡方案 |
| [Lenovo ThinkSystem SR665 V3](https://lenovopress.lenovo.com/lp1608-thinksystem-sr665-v3-server) | 双路 EPYC、24 条 DDR5、16 块 NVMe | 选用双路及六风扇配置 |
| [NVIDIA DGX H100](https://docs.nvidia.com/dgx/dgxh100-user-guide/introduction-to-dgxh100.html) | 8 块 H100 SXM、32 条 DIMM、8 块缓存盘 | 另有两块 M.2 系统盘，模型省略 |
| [Supermicro AS-8125GS-TNHR](https://www.supermicro.com/en/products/system/gpu/8u/as-8125gs-tnhr) | 双路 EPYC、8 块 H200 SXM、12 块 NVMe | 选择 HGX H200 版本，省略 SATA 和扩展盘位 |

进一步阅读可参考 [AMD EPYC 9004 内存通道配置](https://www.amd.com/content/dam/amd/en/documents/epyc-technical-docs/user-guides/amd-epyc-9004-ug-memory-population-recommendations.pdf)、[H100](https://www.nvidia.com/en-us/data-center/h100/)、[H200](https://www.nvidia.com/en-us/data-center/h200/) 和 [NVIDIA HGX 参考架构](https://docs.nvidia.com/reference-architectures/hgx-ai-factory-h100-h200-b200/components)。

当前覆盖上述四个代表性配置。三维几何由两类参数化布局生成。尺寸比例、盘位分组、卡槽、散热器、芯片封装、机内线束和后部端口按教学目的简化。缩略图采用生成式产品示意图。拆解动画展示相对位置，不代表维修顺序。实际采购、接线和维护请核对具体配置的厂商手册。

拓扑采用每路一个 NUMA 节点、内存均衡安装的例子。网卡和磁盘仅展示代表性路径，双路 CPU 下的 PCIe 树按逻辑分组。实际节点、插槽和 GPU 对应关系可通过主机的 `numactl -H`、`lspci -tv` 与 `nvidia-smi topo -m` 交叉核对。

## 扩展机型

- 在 `src/catalog.ts` 增加机型、来源和选配说明，核对 `partsOf`、`subtitles` 与 `lesson`。当前两类模板分别假设双路 2U 风冷与双路 8U 八卡 SXM。新增其他形态时需要补充其独立参数和布局。
- 在 `src/scene/model.ts` 定义组件位置、标注锚点和拆解偏移。通过 `assembly.ts` 按可移动组件及材质批量实例化几何体。独立的散热器层可映射回同一知识条目。
- 在 `src/Workbench.tsx` 与 `src/scene/viewer.ts` 补齐标签、镜头和遮挡规则。后者管理指针拾取、按需重绘与自适应预览。`surfaces.ts` 和 `occlusion.ts` 分别提供程序化表面和深度遮蔽效果。
- 在 `src/Architecture.tsx` 校验实际拓扑、示例路径与对比维度。新增组件类别时，在 `src/Panels.tsx` 配置缩略图映射和相关条目。
- 完成后跑测试与构建，并在桌面和手机宽度下分别检查拆装、旋转、组件拾取、隔离、拓扑和资料链接。
