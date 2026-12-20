// 一个进程、一个 Primary Context、两条 Stream。
// Linux build: nvcc -O2 -std=c++17 context_stream_demo.cu -lcuda -o context_stream_demo
// 本程序验证对象归属、提交顺序与结果，不是并发性能基准。
#include <cuda.h>
#include <cuda_runtime.h>

#include <cmath>
#include <cstddef>
#include <iostream>
#include <stdexcept>
#include <string>

void check_runtime(cudaError_t result, const char* call) {
    if (result != cudaSuccess) {
        throw std::runtime_error(std::string(call) + ": " + cudaGetErrorString(result));
    }
}

void check_driver(CUresult result, const char* call) {
    if (result != CUDA_SUCCESS) {
        const char* message = nullptr;
        cuGetErrorString(result, &message);
        throw std::runtime_error(std::string(call) + ": " +
                                 (message ? message : "unknown CUDA driver error"));
    }
}

// 所有 RAII 对象均不允许复制；析构中不抛异常。
class PrimaryContext {
public:
    explicit PrimaryContext(CUdevice device) : device_(device) {
        check_driver(cuDevicePrimaryCtxRetain(&context_, device_),
                     "cuDevicePrimaryCtxRetain");
    }
    ~PrimaryContext() { cuDevicePrimaryCtxRelease(device_); }
    PrimaryContext(const PrimaryContext&) = delete;
    PrimaryContext& operator=(const PrimaryContext&) = delete;
    CUcontext get() const { return context_; }

private:
    CUdevice device_;
    CUcontext context_ = nullptr;
};

class HostBuffer {
public:
    explicit HostBuffer(std::size_t count) {
        check_runtime(cudaMallocHost(reinterpret_cast<void**>(&data_),
                                     count * sizeof(float)), "cudaMallocHost");
    }
    ~HostBuffer() { if (data_) cudaFreeHost(data_); }
    HostBuffer(const HostBuffer&) = delete;
    HostBuffer& operator=(const HostBuffer&) = delete;
    float* get() const { return data_; }

private:
    float* data_ = nullptr;
};

class DeviceBuffer {
public:
    explicit DeviceBuffer(std::size_t count) {
        check_runtime(cudaMalloc(reinterpret_cast<void**>(&data_),
                                 count * sizeof(float)), "cudaMalloc");
    }
    ~DeviceBuffer() { if (data_) cudaFree(data_); }
    DeviceBuffer(const DeviceBuffer&) = delete;
    DeviceBuffer& operator=(const DeviceBuffer&) = delete;
    float* get() const { return data_; }

private:
    float* data_ = nullptr;
};

class Stream {
public:
    Stream() {
        check_runtime(cudaStreamCreateWithFlags(&stream_, cudaStreamNonBlocking),
                      "cudaStreamCreateWithFlags");
    }
    ~Stream() {
        if (stream_) {
            // 异常退出路径也先等待，避免 Host 缓冲区先于传输结束被释放。
            cudaStreamSynchronize(stream_);
            cudaStreamDestroy(stream_);
        }
    }
    Stream(const Stream&) = delete;
    Stream& operator=(const Stream&) = delete;
    cudaStream_t get() const { return stream_; }

private:
    cudaStream_t stream_ = nullptr;
};

__global__ void add(const float* a, const float* b, float* c, int n) {
    const int i = blockIdx.x * blockDim.x + threadIdx.x;
    if (i < n) c[i] = a[i] + b[i];
}

int main() {
    try {
        // 示例只使用 CUDA 可见列表中的第 0 个设备。
        check_runtime(cudaSetDevice(0), "cudaSetDevice");
        check_runtime(cudaFree(nullptr), "initialize runtime");
        CUcontext current = nullptr;
        check_driver(cuCtxGetCurrent(&current), "cuCtxGetCurrent");
        CUdevice device;
        check_driver(cuDeviceGet(&device, 0), "cuDeviceGet");
        PrimaryContext primary(device);

        std::cout << "Runtime current CUcontext: " << current << '\n'
                  << "Retained primary context: " << primary.get() << '\n';
        if (!current || current != primary.get()) {
            throw std::runtime_error("Runtime is not using the expected primary context");
        }

        constexpr int n = 1 << 20;
        constexpr int half = n / 2;
        HostBuffer a(n), b(n), c(n);
        DeviceBuffer d_a(n), d_b(n), d_c(n);
        // 后创建 Stream，使异常路径中 Stream 先析构，再释放缓冲区。
        Stream streams[2];

        for (int i = 0; i < n; ++i) {
            a.get()[i] = static_cast<float>(i % 101);
            b.get()[i] = static_cast<float>(i % 37);
        }

        for (int part = 0; part < 2; ++part) {
            const int offset = part * half;
            const std::size_t bytes = half * sizeof(float);
            const cudaStream_t stream = streams[part].get();
            check_runtime(cudaMemcpyAsync(d_a.get() + offset, a.get() + offset,
                                          bytes, cudaMemcpyHostToDevice, stream),
                          "copy a to device");
            check_runtime(cudaMemcpyAsync(d_b.get() + offset, b.get() + offset,
                                          bytes, cudaMemcpyHostToDevice, stream),
                          "copy b to device");

            add<<<(half + 255) / 256, 256, 0, stream>>>(
                d_a.get() + offset, d_b.get() + offset, d_c.get() + offset, half);
            check_runtime(cudaGetLastError(), "launch add");
            check_runtime(cudaMemcpyAsync(c.get() + offset, d_c.get() + offset,
                                          bytes, cudaMemcpyDeviceToHost, stream),
                          "copy result to host");
        }

        // 检查异步执行错误，并保证 CPU 读取结果前传输已完成。
        for (const Stream& stream : streams) {
            check_runtime(cudaStreamSynchronize(stream.get()), "cudaStreamSynchronize");
        }
        for (int i = 0; i < n; ++i) {
            if (std::fabs(c.get()[i] - (a.get()[i] + b.get()[i])) > 1e-5f) {
                throw std::runtime_error("incorrect result at index " + std::to_string(i));
            }
        }
        std::cout << "PASS: one primary context, two streams, " << n
                  << " verified elements. Kernel overlap is not asserted.\n";
        return 0;
    } catch (const std::exception& error) {
        std::cerr << "ERROR: " << error.what() << '\n';
        return 1;
    }
}
