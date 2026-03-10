Linux Kernel & Filesystem Images for v86 Emulator
===================================================

IMPORTANT: The v86 runtime (v86_all.js and v86.wasm) are now included locally 
and will load from your hosted files. However, you still need Linux kernel 
and filesystem images to boot.

STATUS:
✅ v86 runtime files: INCLUDED (/v86_all.js, /v86.wasm)
⚠️  Linux images: DOWNLOAD REQUIRED

DOWNLOAD THESE FILES:
1. Linux Kernel (choose one):
   - vmlinux.bin (recommended)
   - bzImage

2. Root Filesystem (choose one):
   - rootfs.cpio (BusyBox)
   - rootfs-busybox-x86.cpio

DOWNLOAD INSTRUCTIONS:

Option 1: From GitHub (v86 project)
   Visit: https://github.com/copy/v86
   Download from releases or examples folder

Option 2: Build your own
   Follow v86 documentation to create custom images

Option 3: Use online mirrors (automatic fallback)
   The app will automatically try these if local files aren't found:
   - https://copy.sh/v86/images/
   - https://bellard.org/jslinux/
   
Note: Images are large (20-50 MB each), so local hosting is recommended 
for faster boot times.

CURRENT FALLBACK:
If you don't place files here, the app will attempt to load from 
remote CDN sources automatically (requires internet connection).
