---
title: Docker 安装
description: 使用 Docker 部署 NG Gateway（All-in-one）：下载安装、升级卸载、运行时目录与配置、日志、健康检查与默认账号。
---

# Docker 安装

本文档按“产品级安装手册”的顺序组织：**下载安装 → 升级卸载 → 运行时目录与配置 → 日志 → 健康检查与访问信息**。

## 1. 前置条件

- **Docker Engine**（建议 20.10+）
- **Docker Compose**（可选，用于编排）

## 2. 下载 / 安装

### 2.1 拉取镜像

将 `GATEWAY_TAG` 设为已发布的 Gateway 产品版本，去掉 Git 标签的前导 `v`。安装前核对镜像摘要。升级时先选定新版本，备份配置、数据库及其配对的安装身份，再更换容器。

```bash
docker pull "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
```

### 2.2 安装并启动

```bash
docker run -d --name ng-gateway \
  --privileged=true \
  --restart unless-stopped \
  -p 8978:5678 \
  -v gateway-data:/app/data \
  -v gateway-drivers:/app/drivers/custom \
  -v gateway-plugins:/app/plugins/custom \
  "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
```

::: tip 参数说明

| 参数 | 说明 |
| :-- | :-- |
| `-p 8978:5678` | 映射 Web UI/API 端口（HTTP） |
| `-v gateway-data:/app/data` | **重要**：持久化核心数据（SQLite 数据库、配置等） |
| `-v gateway-drivers:/app/drivers/custom` | 持久化自定义驱动 |
| `-v gateway-plugins:/app/plugins/custom` | 持久化自定义插件 |

:::

## 3. 升级 / 卸载

### 3.1 升级

```bash
docker pull "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
docker rm -f ng-gateway

# 使用与之前一致的端口/volume/环境变量重新启动
docker run -d --name ng-gateway \
  --privileged=true \
  --restart unless-stopped \
  -p 8978:5678 \
  -v gateway-data:/app/data \
  -v gateway-drivers:/app/drivers/custom \
  -v gateway-plugins:/app/plugins/custom \
  "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
```

### 3.2 卸载

```bash
docker rm -f ng-gateway
```

::: warning 注意上述卸载不会删除 `gateway-data` 等 volumes；如果你要“彻底清空数据”，需要额外删除对应 volume（务必确认后再做）。:::

## 4. 运行时目录

- **数据与配置持久化**：`/app/data`（建议用 `gateway-data` volume）
- **自定义驱动目录**：`/app/drivers/custom`（建议用 `gateway-drivers` volume）
- **自定义插件目录**：`/app/plugins/custom`（建议用 `gateway-plugins` volume）

## 5. 配置方式

> 在容器场景，**推荐使用环境变量覆盖配置**：使用 `NG__...`（适合 K8s / Compose / 自动化运维）

镜像默认只监听 HTTP；启用 HTTPS 必须显式选择 `web.tls` 身份。`managed` 示例把 store 放在命名数据卷 `/app/data/pki/web`，升级时复用同一卷与真实 DNS/IP 名称，不能换成临时容器层。已有身份选择 `provided`，用 `NG__WEB__TLS__CERTIFICATE` 与 `NG__WEB__TLS__PRIVATE_KEY` 指向原常规文件；私钥需属于进程用户并禁止 group/other 访问。旧 `NG__WEB__SSL__*` 直接拒绝，没有兼容别名。HTTP 监听配置独立保留。

### 5.1 示例：使用环境变量覆盖端口与日志级别

```bash
docker run -d --name ng-gateway \
  -e NG__WEB__PORT=5678 \
  -p 8979:5679 \
  -e NG__WEB__TLS__MODE=managed \
  -e NG__WEB__TLS__PORT=5679 \
  -e NG__WEB__TLS__STORE=/app/data/pki/web \
  -e NG__WEB__TLS__DNS_NAMES=gateway.example.com \
  -e RUST_LOG=info \
  -v gateway-data:/app/data \
  -v gateway-drivers:/app/drivers/custom \
  -v gateway-plugins:/app/plugins/custom \
  -p 8978:5678 \
  "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
```

### 5.2 示例：使用 env 文件

创建 `.env`：

```bash
cat > .env <<'EOF'
NG__WEB__PORT=5678
NG__WEB__TLS__MODE=managed
NG__WEB__TLS__PORT=5679
NG__WEB__TLS__STORE=/app/data/pki/web
NG__WEB__TLS__DNS_NAMES=gateway.example.com
RUST_LOG=info
EOF
```

启动：

```bash
docker run -d --name ng-gateway \
  --env-file ./.env \
  -p 8979:5679 \
  -v gateway-data:/app/data \
  -v gateway-drivers:/app/drivers/custom \
  -v gateway-plugins:/app/plugins/custom \
  -p 8978:5678 \
  "shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}"
```

::: warning 注意生产环境务必持久化 `/app/data`（`gateway-data` volume），否则容器重建会丢失配置与数据库。:::

## 6. 查看日志

```bash
docker logs -f --tail=200 ng-gateway
```

## 7. 健康检查

健康检查：

```bash
curl -fsS "http://127.0.0.1:8978/health/ready" && echo
```

## 8. 默认访问地址

- **UI**：`http://<host-ip>:8978/`
- **API**：`http://<host-ip>:8978/api`

::: tip

- 默认账号: system_admin
- 默认密码: system_admin :::

## 9. 使用 Docker Compose（可选）

创建 `docker-compose.yaml` 文件：

```yaml
version: '3.8'

services:
  gateway:
    image: shiyuecamus/ng-gateway:${GATEWAY_TAG:?Select a published Gateway version}
    container_name: ng-gateway
    restart: unless-stopped
    ports:
      - '8978:5678'
      - '8979:5679'
    volumes:
      - gateway-data:/app/data
      - gateway-drivers:/app/drivers/custom
      - gateway-plugins:/app/plugins/custom
    environment:
      - TZ=Asia/Shanghai
      # - RUST_LOG=info # 调整日志级别

volumes:
  gateway-data:
  gateway-drivers:
  gateway-plugins:
```

启动：

```bash
docker-compose up -d
```

查看日志：

```bash
docker-compose logs -f --tail=200
```

升级：

```bash
docker-compose pull
docker-compose up -d
```
