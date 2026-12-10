"""Cross-platform importer lease and preview text cleanup."""
import errno
import os
import unicodedata


if os.name == "nt":
    import ctypes
    from ctypes import wintypes
    import msvcrt

    class _Overlapped(ctypes.Structure):
        _fields_ = [("internal", ctypes.c_size_t), ("internal_high", ctypes.c_size_t),
                    ("offset", wintypes.DWORD), ("offset_high", wintypes.DWORD), ("event", wintypes.HANDLE)]

    _lock_file = ctypes.WinDLL("kernel32", use_last_error=True).LockFileEx
    _lock_file.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD,
                           wintypes.DWORD, ctypes.POINTER(_Overlapped)]
    _lock_file.restype = wintypes.BOOL


def try_import_lock(file):
    """Acquire an exclusive nonblocking lock, released when the file closes."""
    if os.name == "nt":
        flags = 1 | 2  # FAIL_IMMEDIATELY | EXCLUSIVE_LOCK
        if _lock_file(msvcrt.get_osfhandle(file.fileno()), flags, 0, 1, 0, ctypes.byref(_Overlapped())):
            return True
        error = ctypes.get_last_error()
        if error == 33:  # ERROR_LOCK_VIOLATION (not an unrelated access error)
            return False
        raise ctypes.WinError(error)
    import fcntl
    try:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as exc:
        if exc.errno in (errno.EACCES, errno.EAGAIN):
            return False
        raise
    return True


def clean_preview(text, limit):
    if not isinstance(text, str):
        return ""
    text = " ".join("".join(c for c in text if c.isspace() or unicodedata.category(c)[0] != "C").split())
    return text if len(text) <= limit else text[:limit - 1] + "…"
