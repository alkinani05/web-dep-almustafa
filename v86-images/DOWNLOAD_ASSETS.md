# v86 Assets Download Instructions

The Linux lab currently runs in **JS Shell mode** by default (simple commands only).

To enable **full WebAssembly Linux mode** with script execution support, download these assets:

## Required files
1. **Kernel**: `vmlinux.bin` or `bzImage` (Linux kernel)
2. **Root filesystem**: `rootfs.cpio` or similar (BusyBox userland)

---

## Where to download (pick ONE method)

### Method 1: Manual download from v86 releases
1. Visit: https://github.com/copy/v86/releases
2. Download the latest release assets (look for kernel/rootfs binaries)
3. Extract and place in this directory

### Method 2: Use Alpine Linux state image
Alpine Linux is lightweight and works well with v86:
1. Download from v86's image mirror (requires VPN or working access):
   ```
   https://k.copy.sh/v86/alpine-state-end.bin.zst
   ```
2. Decompress if .zst (use zstd tool)
3. Place in this directory as `alpine.bin`

### Method 3: Build your own with Buildroot
1. Download Buildroot: https://buildroot.org/download.html
2. Configure:
   - Target: x86 (i686 or x86_64)
   - Enable BusyBox with ash shell
   - Build kernel with initrd support
3. Build: `make`
4. Copy output:
   - Kernel: `output/images/bzImage` → `bzImage`
   - Rootfs: `output/images/rootfs.cpio` → `rootfs.cpio`

### Method 4: Use pre-built Linux images from internet
Search for "v86 linux images" or "buildroot x86 images"
- Must be x86-compatible
- Must have initrd/initramfs or separate rootfs

---

## After downloading

1. Place files in this directory:
   ```
   public/v86-images/
   ├── bzImage (or vmlinux.bin)
   └── rootfs.cpio
   ```

2. Update LinuxLabPage.tsx kernel/rootfs URLs if needed:
   ```typescript
   const kernelUrl = await pickAvailableUrl([
     '/v86-images/bzImage',  // your local file
     '/v86-images/vmlinux.bin',
     ...
   ]);
   ```

3. Rebuild and deploy:
   ```bash
   npm run build
   firebase deploy --only hosting
   ```

4. In the lab UI, click "🖥️ WebAssembly (Full Linux)" to enable it

---

## Current mode

**Default: JS Shell (Simple)**
- Works immediately, no downloads needed
- Basic commands: echo, ls, cat, touch, mkdir, rm, cd
- No script execution (cannot run .sh files)
- Submit verification works

**After adding assets: WebAssembly (Full Linux)**
- Full BusyBox Linux environment
- Run shell scripts from Lab Examples
- All POSIX sh commands
- Submit verification works

---

## Troubleshooting

**"Linux images not found" error**
- Assets are missing or URLs are wrong
- Lab falls back to JS Shell automatically
- Click "⚡ JS Shell (Simple)" to use fallback mode explicitly

**WebAssembly mode doesn't boot**
- Check browser console for errors
- Verify files are accessible at `/v86-images/bzImage` and `/v86-images/rootfs.cpio`
- Try a different kernel/rootfs pair
- Use JS Shell mode as reliable alternative

---

## Notes

- The default mode is now **JS Shell** to ensure the lab works out-of-the-box
- Students can switch modes using the toggle in the lab UI
- Their preference is saved in browser localStorage
- WebAssembly mode requires ~10-30MB of downloads for kernel+rootfs
