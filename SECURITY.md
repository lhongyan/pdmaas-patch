# Security

## 信任模型

`pdmaas-patch` 会修改 PDMaas 安装目录下的 `resources/app.asar` 中的 `build/main.js`，用于注入主题和界面增强脚本。请只从本仓库或其 Release 获取补丁，不要使用来源不明的 forks 或二次打包脚本。

## 校验安装包

Release 会提供以下文件：

- `pdmaas-patch-<version>.tar.gz`
- `pdmaas-patch-<version>.tar.gz.sha256`
- `install.sh`
- `install.sh.sha256`

建议下载后先校验再执行：

```bash
curl -fsSL https://github.com/lhongyan/pdmaas-patch/releases/download/v1.4.0/pdmaas-patch-1.4.0.tar.gz -o pdmaas-patch-1.4.0.tar.gz
curl -fsSL https://github.com/lhongyan/pdmaas-patch/releases/download/v1.4.0/pdmaas-patch-1.4.0.tar.gz.sha256 -o pdmaas-patch-1.4.0.tar.gz.sha256
sha256sum -c pdmaas-patch-1.4.0.tar.gz.sha256
```

也可以给 `install.sh` 传 `--checksum <sha256>`。

`curl | bash` 会直接执行远程脚本，无法在执行前校验脚本内容；如果网络环境允许，建议先下载 `install.sh` 检查后再运行，或固定 release tag。

## 权限说明

- 如果 PDMaas 安装在 `/opt/PDMaas-Pro`，写入 `app.asar` 需要管理员权限。
- 补丁内容先在用户临时目录生成，`sudo` 只用于最终的文件属性修正和替换，不会以 root 身份执行用户目录中的 Python 脚本。
- 原始 `main.js` 备份保存在 `~/.config/pdmaas-patch/instances/<key>/original-main.js`。

## 报告问题

如果发现安全问题，请通过 GitHub Issue 私下联系仓库维护者（或使用 Security Advisory），不要在公开 Issue 中直接贴出敏感细节。
