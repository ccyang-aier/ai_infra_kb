# 教学示例

这些示例与[正文](../README.md)配合阅读。目标是观察 CUDA 对象归属和普通显存分配，不是完整的 GPU 共享性能或隔离测试套件。

## 1. 一个 Primary Context 与两条 Stream

文件：[context_stream_demo.cu](context_stream_demo.cu)。

要求：Linux、可用的 NVIDIA GPU/驱动、CUDA Toolkit；建议 CUDA 12 或更新版本，并按实际 GPU 选择编译目标。容器内还需要正确提供 GPU 设备及宿主机驱动库。

```bash
nvcc -O2 -std=c++17 context_stream_demo.cu -lcuda -o context_stream_demo
./context_stream_demo
```

如果需要指定架构，可在确认设备支持后增加对应的 `-arch=sm_XX` 参数。二进制文件只供本地实验，无需提交到知识库。

程序使用约 12 MiB 显式设备数组和约 12 MiB 页锁定 Host 缓冲区，另外还有运行时开销。它打印 Runtime 当前 Context 与本进程保留的 Primary Context，分两条 Stream 完成向量加法，等待完成并逐元素校验。

正确运行时输出包含 `PASS`。它不保证两个 Kernel 实际重叠，不输出性能提升百分比，也不能通过跨进程比较句柄数值来判断共享。

## 2. 一次有限的普通显存申请

文件：[memory_probe.py](memory_probe.py)。

要求：Linux、Python 3、能加载 `libcuda.so.1` 的驱动环境。无需 PyTorch 或 CUDA Toolkit 编译器。`--help` 不加载驱动库，可以在其他系统阅读参数。

```bash
python3 memory_probe.py --help
python3 memory_probe.py --device 0 --mib 64 --hold-seconds 5
```

脚本保留设备的 Primary Context、设置当前 Context，打印显存视图，申请一块指定大小的设备内存，等待后释放。默认只申请 64 MiB，不会循环分配到 OOM。`--device` 使用 CUDA 可见设备编号；设置可见列表后，它不一定等于宿主机 `nvidia-smi` 中的序号。

在有 HAMi 配额的容器中，可选择略低于和略高于额度的请求，验证成功与拒绝。若验证同一控制域内的多进程合计限制，可同时启动两次显式大小的申请，例如：

```bash
# 假设容器被分配 4096 MiB。第二次申请预期无法与第一次完整共存。
python3 memory_probe.py --mib 2304 --hold-seconds 15 &
first_pid=$!
python3 memory_probe.py --mib 2304 --hold-seconds 15
second_status=$?
wait "$first_pid"
first_status=$?
printf 'first=%s second=%s\n' "$first_status" "$second_status"
```

两个进程启动顺序与调度存在竞争，不能预先认定哪一个必须成功。记录二者的日志和退出码，并结合平台账本确认总额限制；若环境本身容量不足，还需要排除真实物理 OOM。需更稳定的启动顺序时，等第一份日志出现 `holding allocation` 后再启动另一进程。

返回码：0 表示普通路径完成；2 表示驱动加载、API 或分配失败；3 表示清理失败；130 表示键盘中断并已尝试清理。参数错误同样由 argparse 返回 2。

这个探针不触碰分配内容，不检验异步分配、VMM、UVM、Graph、NCCL 或框架缓存池，也不是对抗性安全测试。只改变调度器的逻辑超售倍率，不保证超出物理容量的申请成功。

## 3. 验证状态

编写时完成 Python 语法与命令行检查、Markdown 链接和资源引用检查。当前环境未找到 `nvcc`，且不是本文的 Linux GPU 实验环境，因此 CUDA 示例尚未编译，两个示例均未执行 GPU 路径；正文没有引用它们产生的性能数据。
