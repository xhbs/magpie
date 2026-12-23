# Magpie ChatGPT 登录扩展

这个 Chrome 扩展配合 Magpie 网页版完成 ChatGPT 浏览器 OAuth 登录。Magpie 服务器生成授权链接并保存令牌，扩展在本机 Chrome 的 OpenAI 登录页填写账号、密码和 TOTP 验证码，并把浏览器最终到达的 localhost:1455/auth/callback 地址交回当前 Magpie 页面。

## 安装

1. 在 Chrome 打开 chrome://extensions/，启用开发者模式。
2. 选择“加载已解压的扩展程序”，选中本目录。
3. 打开 Magpie 网页。扩展后台会自动连接所有已打开或之后打开的 Magpie 标签页，不会切换标签焦点。
4. 在扩展弹窗填写账号列表并点击“保存账号”，之后可以单独启动批量授权。启动任务会自动打开 Magpie、定位 ChatGPT 供应商、添加账号、发起浏览器授权，并捕获最终到达 localhost:1455/auth/callback 的地址。

扩展弹窗会检查所有 Magpie 标签页里的桥接脚本。至少一个标签页连通时显示“已连接 Magpie”，否则显示“未连接 Magpie”。

账号区域支持每行一个账号，格式为“账号----密码----2FA 密钥”。“保存账号”只保存到扩展本地，不打开页面、不切换标签，也不启动授权。“自动打开 Magpie 并批量授权”会保存列表并启动批次。Magpie 页面加载桥接脚本后会自动恢复任务，定位 ChatGPT 入口，逐个设置当前账号凭据，发起浏览器授权，等待回调完成后继续下一个账号。ChatGPT 供应商不存在时，第一次授权会由 Magpie 自动创建。

当 Magpie 已将一个已保存账号识别为登录失效时，会自动为该账号发起 OAuth。扩展通过账号名选择相应的本地凭据并继续登录。

需要保持 Chrome 和 Magpie 网页打开。若 OpenAI 显示人机验证、账号确认或其他没有可识别输入框的页面，需要在本机浏览器完成该页面，然后扩展继续捕获回调。

账号、密码和 TOTP 密钥只写入 Chrome 的 storage.local，不会发给 Magpie 服务器或扩展作者。Chrome 扩展本地存储不是系统凭据库，使用此扩展的浏览器配置目录应由操作系统账号保护。停止批量授权会清除当前批次和运行状态。

## Ubuntu Docker 部署

Magpie 网页端联动代码在 Magpie 服务端运行，因此服务器不能继续使用官方的 ghcr.io/yetone/magpie 镜像。Ubuntu 容器不需要安装 Chrome 或图形依赖，Chrome 扩展安装在你日常使用的电脑上。

启用 fork 的 GitHub Actions 后，在 main 分支推送改动会由仓库 Docker 工作流构建并发布 ghcr.io/xhbs/magpie:edge。服务器的 Compose 配置将原镜像改为 ghcr.io/xhbs/magpie:edge。之后执行 docker compose pull 和 docker compose up -d，保留现有 /config 数据卷、端口和环境变量。

若先在服务器本机验证，可从 fork 根目录运行 docker build -t magpie-chatgpt-auth .，再将 Compose 镜像临时设为 magpie-chatgpt-auth，并用 docker compose up -d --no-build 重建容器。

当前改动只在本地仓库，尚未推送到 GitHub，所以 ghcr.io/xhbs/magpie:edge 还不会包含这些改动。正式发布前先确认 fork 的 Docker Actions 已成功完成，再更新服务器镜像。

## 验证

在仓库根目录运行 node --test browser-extension/chatgpt-auth/totp.test.cjs。
