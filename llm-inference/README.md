# 大模型推理引擎与加速（LLM Inference）

本目录用于沉淀大模型推理引擎、推理加速技术与性能优化相关的系列知识。

内容范围包括：

- 推理基础：Prefill、Decode、KV Cache 与推理性能指标。
- 推理引擎：引擎架构、请求调度、批处理与显存管理。
- 加速技术：高效注意力、模型量化、推测解码与算子优化。
- 分布式推理：并行策略、通信优化与 Prefill/Decode 分离。
- 实践经验：引擎部署、性能评测、瓶颈分析与调优。

## 教程与调研

- [大 EP 推理教程：DeepSeek-V4.1-Flash-1214 在昇腾 910C 上的并行部署](large-ep/README.md)：从显存预算和 TP、EP 算起，推导 Atlas 800I A3 的 DP4 × TP4 与 EP16，追踪 vLLM 的进程分组、内外部调度、多端口通信和昇腾 MC² 执行路径，附模拟实验与单机启动脚本。
- [从 CUDA 上下文到 GPU 资源池：理解 GPU 切分、共享与池化](gpu-partitioning-and-pooling/README.md)：完整中文教程，循序讲解 CUDA Context / Stream、MPS / MIG、HAMi 实现、Kubernetes 调度与四类池化方式，附手绘示意图、教学示例及参考资料。
- [GPU 切分、共享与池化：资料调研与教程框架](gpu-partitioning-and-pooling/research-outline.md)：GPU / CUDA 基础、MPS / MIG / vGPU、HAMi 软件共享、Kubernetes DRA、远程 GPU 与 LLM 服务池化；资料检索截止 2026-11-18。
