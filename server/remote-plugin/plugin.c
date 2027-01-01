// Freestanding wasm32. The only preopened directory is the private /storage
// mount. Publish the Users service response atomically for a read-only relay.
typedef unsigned long long Handle;
typedef unsigned int Size;
#define IMPORT(module, name) __attribute__((import_module(module), import_name(#name)))
#define EXT(name) IMPORT("extism:host/env", name)
EXT(alloc) Handle alloc(Handle);
EXT(store_u8) void store_u8(Handle, unsigned char);
EXT(load_u8) unsigned char load_u8(Handle);
EXT(length) Handle length(Handle);
EXT(error_set) void error_set(Handle);
IMPORT("extism:host/user", users_getusers) Handle users_getusers(Handle);
IMPORT("extism:host/user", scheduler_schedulerecurring) Handle scheduler_schedulerecurring(Handle);

#define WASI(name) IMPORT("wasi_snapshot_preview1", name)
struct iovec { const char *data; Size size; };
WASI(path_open) int path_open(int, int, const char *, Size, int, Handle, Handle, int, int *);
WASI(fd_write) int fd_write(int, const struct iovec *, Size, Size *);
WASI(fd_close) int fd_close(int);
WASI(path_rename) int path_rename(int, const char *, Size, int, const char *, Size);

static Handle string(const char *s) {
    Size n = 0;
    while (s[n]) ++n;
    Handle p = alloc(n);
    for (Size i = 0; i < n; ++i) store_u8(p + i, s[i]);
    return p;
}

static int fail(const char *message) {
    error_set(string(message));
    return -1;
}

static int refresh(void) {
    Handle users = users_getusers(string("{}"));
    Handle size = length(users);
    if (!size || size > 1024 * 1024) return fail("Invalid users response");
    int file;
    const int storage = 3;
    // WASI CREAT | TRUNC, FD_WRITE.
    if (path_open(storage, 0, "access.tmp", 10, 9, 64, 0, 0, &file))
        return fail("Cannot open /storage/access.tmp");
    for (Size offset = 0; offset < size;) {
        char buf[4096];
        Size n = size - offset, written;
        if (n > sizeof buf) n = sizeof buf;
        for (Size i = 0; i < n; ++i) buf[i] = load_u8(users + offset + i);
        struct iovec chunk = {buf, n};
        if (fd_write(file, &chunk, 1, &written) || written != n) {
            fd_close(file);
            return fail("Cannot write access list");
        }
        offset += n;
    }
    if (fd_close(file) || path_rename(storage, "access.tmp", 10, storage, "access.json", 11))
        return fail("Cannot publish access list");
    return 0;
}

__attribute__((export_name("nd_on_init"))) int init(void) {
    Handle reply = scheduler_schedulerecurring(string(
        "{\"cronExpression\":\"@every 15s\",\"payload\":\"\",\"scheduleId\":\"access\"}"));
    // The host returns either {"newScheduleId":...} or {"error":...}.
    if (length(reply) < 3 || load_u8(reply + 2) != 'n')
        return fail("Cannot schedule access refresh");
    return refresh();
}

__attribute__((export_name("nd_scheduler_callback"))) int tick(void) {
    return refresh();
}
