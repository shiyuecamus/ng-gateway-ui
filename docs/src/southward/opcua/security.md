---
title: 'OPC UA 端点、证书与本机凭据'
description: '从独立调试到正式连接，核对服务器、客户端应用与用户身份，并处理凭据轮换。'
---

## 确认三种身份

在“南向 → 设备接入”选择 OPC UA。独立调试只允许访问部署时批准的具体地址和接口。已在役设备只能观察现有通信。恢复未完成接入不会自动连接设备。

1. **服务器应用**。核对 `url`、`serverUri`、安全模式和服务端证书。使用公开证书文件预览主体、主机名、应用 URI、有效期和 SHA-256。通过独立可信渠道核对指纹，再确认固定该证书。发现应答中的证书信息只能用于比对。
2. **网关客户端应用**。`applicationUri` 标识本机应用。同一安装上的同一 URI 共用一份应用证书和密钥。设置新的 URI 会选择另一份身份。在服务列表中可下载公钥证书，供站端管理员登记。确认绑定后，`clientCertificateSha256` 约束本次投运使用的客户端证书。调试和正式会话使用独立的服务端信任目录。
3. **用户身份**。普通匿名连接使用 `{"kind":"anonymous"}`。用户名密码、已签发令牌和用户证书分别使用 `userPassword`、`issuedToken`、`certificate`。这些身份只允许在 `SignAndEncrypt` 模式下使用，并要求准确的 `serverUri` 与单张固定的服务器证书。选择端点只表明它声明了对应认证类型。成功登录并读取目录后仍要核验正式采集、质量和控制权限。

安全策略的编号为 0（None）、3（Basic256Sha256）、4（Aes128_Sha256_RsaOaep）、5（Aes256_Sha256_RsaPss）。消息模式的编号为 1（None）、2（Sign）、3（SignAndEncrypt）。无保护连接没有机密性和服务器认证。网关拒绝弃用的 Basic128Rsa15 和 Basic256。生产部署优先选用受支持的加密组合。

## 安装本机用户凭据

由安装管理员在网关运行目录下创建专用的 `credentials/opcua` 目录。Unix 下目录属主为运行用户或 root，建议权限 0700。文件必须属于运行用户或 root，权限设为 0600 或 0400，不得通过软链接或多重硬链接提供。其他平台通过部署 ACL 限制访问。禁止将原件放入版本库、HTTP 请求、导入表或日志。不要把密码或令牌作为命令行参数。

下方为仅保存在设备本机的 UTF-8 文件结构。每份文件使用系统安全随机源新生成的 32 字节私有随机值，编码为 64 个十六进制字符。服务器指纹取证书 DER 原始字节的 SHA-256。三项地址及身份字符串均精确匹配，包括 URL 的末尾斜杠。

```json
{
  "nonce": "<64 random hex characters>",
  "url": "opc.tcp://192.0.2.15:4840/",
  "applicationUri": "urn:example:gateway:west",
  "serverUri": "urn:example:plant:opcua",
  "securityPolicy": 3,
  "serverCertificateSha256": "<64 lowercase hex characters>",
  "identity": {
    "kind": "userPassword",
    "username": "<account>",
    "password": "<local secret>"
  }
}
```

| 认证类型 | 本机文件的 `identity` 字段 |
| --- | --- |
| `userPassword` | `kind`、`username`、`password` |
| `issuedToken` | `kind` 与 `token`，令牌内容按标准 Base64 编码 |
| `certificate` | `kind`、PEM 格式的 `certificate` 和 `privateKey`。用户证书与客户端应用证书分别管理 |

每个配置文件最多 256 KiB。对最终原件（包括空白和换行）计算 SHA-256，以 64 位小写十六进制摘要作文件名，扩展名为 `.json`。将摘要填入页面的“本机凭据引用”。通道配置只保存认证类型和 `auth.credentialRef`。新格式禁止内联用户口令、令牌和私钥。旧通道如需重新录入，应先完成本机凭据部署。

## 投运与更换

预览和提交会核对本机原件。每次新建会话还会重新核对。暂时缺失、文件变化、端点或证书不符时，必须先解决具体原因。修改凭据时安装独立的新原件，更新引用并重新预览。更换正式连接前应确认重连影响。原有会话是否已结束由激活结果给出，单独改写磁盘文件不会立即断开已登录的会话。

当前校验器采用严格的非 CA 应用证书规则。标记为 CA、带路径长度或签发证书权限的应用证书会被拒绝。采用 CA 签发链时还需在对应的信任目录提供发行者和有效的签名吊销列表。临时连接没有从正式通道继承这些资料的路径。不能只凭叶证书推断 CA 链已经过验证。与现场联调前，应对照 [应用证书字段](https://reference.opcfoundation.org/specs/OPC-10000-6/6.2.2) 和 [证书信任校验](https://reference.opcfoundation.org/specs/OPC-10000-4/6.1.3) 核实站端证书与本机配置。

发现失败时先查看阶段。端点不匹配时检查 URL、服务端 URI 和用户类型。凭据不可用时检查引用、文件权限与绑定范围。证书被拒时检查主机名、用途、时间和指纹。服务端拒绝登录时检查账号状态。不得通过关闭证书校验、切换到匿名或扩大目标范围自动重试。
