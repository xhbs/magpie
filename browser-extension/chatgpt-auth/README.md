# Magpie ChatGPT 登录扩展

这个 Chrome 扩展配合 Magpie 网页版完成 ChatGPT 浏览器 OAuth 登录。Magpie 服务器生成授权链接并保存令牌，扩展在本机 Chrome 的 OpenAI 登录页填写账号、密码和 TOTP 验证码，并把浏览器最终到达的 localhost:1455/auth/callback 地址交回当前 Magpie 页面。

## 安装

1. 在 Chrome 打开 chrome://extensions/，启用开发者模式。
2. 选择“加载已解压的扩展程序”，选中本目录。
3. 打开 Magpie 网页，点击扩展图标并选择“连接当前 Magpie 页面”，再允许扩展访问这个 Magpie 网站。桥接脚本会在这个网站后续打开时自动加载。
4. 在扩展窗口填写 ChatGPT 账号、密码和 2FA Secret，保存本机设置。
5. 在 Magpie 的账号添加页选择 ChatGPT，发起新账号的浏览器授权。扩展会接管 OpenAI 登录页，填写账号和密码并提交 TOTP，成功授权后把回调 URL 自动交回 Magpie，账号随后出现在 Magpie 的账号列表中。

需要保持 Chrome 和 Magpie 网页打开。若 OpenAI 显示人机验证、账号确认或其他没有可识别输入框的页面，需要在本机浏览器完成该页面，然后扩展继续捕获回调。

账号、密码和 TOTP 密钥只写入 Chrome 的 storage.local，不会发给 Magpie 服务器或扩展作者。Chrome 扩展本地存储不是系统凭据库，使用此扩展的浏览器配置目录应由操作系统账号保护。

## Ubuntu Docker 部署

Magpie 网页端联动代码在 Magpie 服务端运行，因此服务器不能继续使用官方的 ghcr.io/yetone/magpie 镜像。Ubuntu 容器不需要安装 Chrome 或图形依赖，Chrome 扩展安装在你日常使用的电脑上。

启用 fork 的 GitHub Actions 后，在 main 分支推送改动会由仓库 Docker 工作流构建并发布 ghcr.io/xhbs/magpie:edge。服务器的 Compose 配置将原镜像改为 ghcr.io/xhbs/magpie:edge。之后执行 docker compose pull 和 docker compose up -d，保留现有 /config 数据卷、端口和环境变量。

若先在服务器本机验证，可从 fork 根目录运行 docker build -t magpie-chatgpt-auth .，再将 Compose 镜像临时设为 magpie-chatgpt-auth，并用 docker compose up -d --no-build 重建容器。

当前改动只在本地仓库，尚未推送到 GitHub，所以 ghcr.io/xhbs/magpie:edge 还不会包含这些改动。正式发布前先确认 fork 的 Docker Actions 已成功完成，再更新服务器镜像。

## 验证

在仓库根目录运行 node --test browser-extension/chatgpt-auth/totp.test.cjs。
