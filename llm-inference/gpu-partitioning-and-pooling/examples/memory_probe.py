#!/usr/bin/env python3
"""Linux CUDA 普通分配探针：一次有限分配，不循环申请到 OOM。"""

import argparse
import ctypes
import sys
import time


MIB = 1024 * 1024


class CudaError(RuntimeError):
    pass


class Driver:
    def __init__(self):
        # --help 在加载库之前处理，因此没有 GPU/驱动也能阅读参数说明。
        self.lib = ctypes.CDLL("libcuda.so.1")
        int_p = ctypes.POINTER(ctypes.c_int)
        context_p = ctypes.POINTER(ctypes.c_void_p)
        size_p = ctypes.POINTER(ctypes.c_size_t)
        device_ptr_p = ctypes.POINTER(ctypes.c_uint64)
        self.init = self.bind("cuInit", [ctypes.c_uint])
        self.device_get = self.bind("cuDeviceGet", [int_p, ctypes.c_int])
        self.context_get = self.bind("cuCtxGetCurrent", [context_p])
        self.context_set = self.bind("cuCtxSetCurrent", [ctypes.c_void_p])
        self.primary_retain = self.bind("cuDevicePrimaryCtxRetain", [context_p, ctypes.c_int])
        self.primary_release = self.bind_any(
            ("cuDevicePrimaryCtxRelease_v2", "cuDevicePrimaryCtxRelease"), [ctypes.c_int]
        )
        self.memory_info = self.bind("cuMemGetInfo_v2", [size_p, size_p])
        self.allocate = self.bind("cuMemAlloc_v2", [device_ptr_p, ctypes.c_size_t])
        self.free = self.bind("cuMemFree_v2", [ctypes.c_uint64])
        self.error_name = self.bind(
            "cuGetErrorName", [ctypes.c_int, ctypes.POINTER(ctypes.c_char_p)]
        )

    def bind(self, name, arguments):
        function = getattr(self.lib, name)
        function.argtypes = arguments
        function.restype = ctypes.c_int
        return function

    def bind_any(self, names, arguments):
        for name in names:
            try:
                return self.bind(name, arguments)
            except AttributeError:
                continue
        raise AttributeError(f"CUDA library exports none of: {names}")

    def check(self, result, operation):
        if result != 0:
            name = ctypes.c_char_p()
            self.error_name(result, ctypes.byref(name))
            description = name.value.decode() if name.value else str(result)
            raise CudaError(f"{operation}: {description} ({result})")

    def report(self, stage):
        free, total = ctypes.c_size_t(), ctypes.c_size_t()
        self.check(self.memory_info(ctypes.byref(free), ctypes.byref(total)), "cuMemGetInfo")
        print(
            f"{stage}: free={free.value / MIB:.1f} MiB, "
            f"total={total.value / MIB:.1f} MiB",
            flush=True,
        )

    def cleanup(self, function, argument, operation):
        # 保留主错误；清理失败会单独报告并让程序返回非零值。
        result = function(argument)
        if result:
            print(f"cleanup error: {operation} returned {result}", file=sys.stderr)
        return result == 0


def positive_int(value):
    number = int(value)
    if number <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return number


def nonnegative_int(value):
    number = int(value)
    if number < 0:
        raise argparse.ArgumentTypeError("must be a nonnegative integer")
    return number


def probe(driver, device_index, mib, hold_seconds):
    driver.check(driver.init(0), "cuInit")
    device = ctypes.c_int()
    driver.check(driver.device_get(ctypes.byref(device), device_index), "cuDeviceGet")
    previous, primary = ctypes.c_void_p(), ctypes.c_void_p()
    driver.check(driver.context_get(ctypes.byref(previous)), "cuCtxGetCurrent")
    driver.check(driver.primary_retain(ctypes.byref(primary), device), "retain primary context")
    pointer = ctypes.c_uint64()
    cleanup_ok = True
    try:
        driver.check(driver.context_set(primary), "cuCtxSetCurrent")
        driver.report("before allocation")
        print(f"requesting one allocation of {mib} MiB", flush=True)
        driver.check(driver.allocate(ctypes.byref(pointer), mib * MIB), "cuMemAlloc")
        driver.report("after allocation")
        print(f"holding allocation for {hold_seconds} seconds", flush=True)
        time.sleep(hold_seconds)
        driver.check(driver.free(pointer), "cuMemFree")
        pointer.value = 0
        driver.report("after free")
    finally:
        if pointer.value:
            cleanup_ok &= driver.cleanup(driver.free, pointer, "cuMemFree")
        cleanup_ok &= driver.cleanup(driver.context_set, previous, "restore context")
        cleanup_ok &= driver.cleanup(driver.primary_release, device, "release primary context")
    return 0 if cleanup_ok else 3


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", type=nonnegative_int, default=0,
                        help="CUDA-visible device ordinal (default: 0)")
    parser.add_argument("--mib", type=positive_int, default=64,
                        help="one allocation size in MiB (default: 64)")
    parser.add_argument("--hold-seconds", type=nonnegative_int, default=0,
                        help="time to hold a successful allocation (default: 0)")
    args = parser.parse_args()
    if not sys.platform.startswith("linux"):
        parser.error("this probe targets Linux and libcuda.so.1")
    # 防止显式参数在 ctypes 的 size_t 转换中溢出。
    if args.mib * MIB > ctypes.c_size_t(-1).value:
        parser.error("allocation size exceeds size_t range")
    try:
        return probe(Driver(), args.device, args.mib, args.hold_seconds)
    except (OSError, AttributeError, CudaError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        print("interrupted; cleanup attempted", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
