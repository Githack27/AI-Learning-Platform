import ctypes
import os
import resource


def restrict_student():
    resource.setrlimit(resource.RLIMIT_NPROC, (100, 100))
    resource.setrlimit(resource.RLIMIT_NOFILE, (512, 512))
    # .NET maps its JIT code heap through memfd; a 16 MB file limit broke it.
    # The container also bounds all writable storage and total resident memory.
    resource.setrlimit(resource.RLIMIT_FSIZE, (134217728, 134217728))
    resource.setrlimit(resource.RLIMIT_CPU, (45, 45))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    if ctypes.CDLL(None).prctl(38, 1, 0, 0, 0) != 0:
        os._exit(126)
    lib = ctypes.CDLL("libseccomp.so.2")
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
    lib.seccomp_rule_add.argtypes = [
        ctypes.c_void_p,
        ctypes.c_uint32,
        ctypes.c_int,
        ctypes.c_uint,
    ]
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    context = lib.seccomp_init(0x7FFF0000)
    if not context:
        os._exit(126)
    for name in (
        "ptrace",
        "process_vm_readv",
        "process_vm_writev",
        "mount",
        "umount2",
        "pivot_root",
        "unshare",
        "setns",
        "bpf",
        "keyctl",
        "perf_event_open",
    ):
        number = lib.seccomp_syscall_resolve_name(name.encode())
        if number >= 0 and lib.seccomp_rule_add(context, 0x00050001, number, 0) != 0:
            os._exit(126)

    class Compare(ctypes.Structure):
        _fields_ = [
            ("arg", ctypes.c_uint),
            ("op", ctypes.c_int),
            ("a", ctypes.c_uint64),
            ("b", ctypes.c_uint64),
        ]

    lib.seccomp_rule_add_array.argtypes = [
        ctypes.c_void_p,
        ctypes.c_uint32,
        ctypes.c_int,
        ctypes.c_uint,
        ctypes.POINTER(Compare),
    ]
    # Permit local runtime IPC (AF_UNIX), never IPv4, IPv6, raw or netlink sockets.
    rule = Compare(0, 1, 1, 0)
    if (
        lib.seccomp_rule_add_array(
            context,
            0x00050001,
            lib.seccomp_syscall_resolve_name(b"socket"),
            1,
            ctypes.byref(rule),
        )
        != 0
        or lib.seccomp_load(context) != 0
    ):
        os._exit(126)
    lib.seccomp_release(context)
