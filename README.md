# luci-app-nikki-override

面向 OpenWrt / ImmortalWrt `luci-app-nikki` 的**零冲突 LuCI 界面与核心安全更新覆盖包**。

通过独立的 LuCI 菜单路由（`zz-nikki-override.json`）、独立前端视图与独立 `rpcd` ubus 对象（`luci.nikki-override`）实现无侵入覆写，**后续任意执行 `opkg upgrade luci-app-nikki` 都不会覆盖定制界面与功能**，卸载即可秒回官方原版。

## 主要增强功能

1. **运行状态与控制卡片**：顶部实时状态徽章、插件/核心版本显示（零内存尖峰缓存读取）、最新运行日志倒序预览，按钮顺序为 `启动 / 停止 / 重载 / 重启 / 更新面板 / 打开面板 ↗ / 更新核心 / 上传核心…`。
2. **开机自启复选框**：集成至「插件配置」表单内，与 `/etc/rc.d/S99nikki` 实时联动，不污染 `/etc/config/nikki`。
3. **小闪存零 OOM 核心更新（在线 + 手动）**：
   - **在线更新核心**：直连 `Ausar-R/mihomo-upx` 流式下载解压 UPX 压缩版 ARM64 核心到 `/tmp`（峰值仅 ~13 MB），完成架构/SHA256/闪存余量预校验后再确认替换。
   - **手动上传核心**：支持上传原始 ARM64 ELF 或 `.gz`（推荐先 `upx --best --lzma` 压缩），停服后再单次自检并缓存版本号，写入或校验失败自动回滚旧核心。
4. **日志页增强**：应用日志与核心日志均改为最新置顶倒序显示、保留滚动位置、增加「回到顶部」按钮与中文脱敏诊断报告标签页。
5. **系统升级持久化**：自带 `/lib/upgrade/keep.d/luci-app-nikki-override`，`sysupgrade` 升级固件时自动保留。

## 安装与卸载

从 [Releases](https://github.com/NsCrosu/luci-app-nikki-override/releases) 下载最新 `.ipk`：

```sh
# 安装（无需 --force-overwrite，与 luci-app-nikki 零文件冲突）
opkg install luci-app-nikki-override_*.ipk

# 卸载（立即无损还原官方原版界面）
opkg remove luci-app-nikki-override
```

## 本地构建

```sh
python3 build-ipk.py 1.0.0-1
# 产物：dist/luci-app-nikki-override_1.0.0-1_all.ipk
```
