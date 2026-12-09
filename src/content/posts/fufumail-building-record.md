---
title: 基于阿里邮箱的FufuMail
published: 2026-12-01
description: 记录 FufuMail 从无到有的诞生。
tags: [FufuMail, Next.js, Spring Boot, 邮件, 开发记录]
category: 开发记录
draft: false
---

---
title: 基于阿里邮箱的FufuMail
published: 2026-12-01
description: 记录 FufuMail 从无到有的诞生。
tags: [FufuMail, Next.js, Spring Boot, 邮件, 开发记录]
category: 开发记录
draft: false
---

## 一个拼写错误

说来有趣，FufuMail 的诞生竟然源于一次 Gmail 账号注册失误。

作为一名芙厨，我一直想注册 `furina.de.fontaine@gmail.com` 这个邮箱地址。然而，我在注册时竟然将 Furina 拼成了 Furuna。当我意识到这个错误时，却发现正确的用户名已经无法注册了。

说不遗憾肯定是假的，那可是一个相当漂亮的邮箱靓号。

不过转念一想，既然已经拥有 furinafans.com，为什么不使用自己的域名创建邮箱呢？

于是，在经历了等一系列折腾之后，我最终选择了阿里云企业邮箱免费版，获得了 50 个独立邮箱账号及每个账号 5 GB 的存储空间。

我也终于拥有了自己的邮箱：

**furina.de.fontaine@furinafans.com**

## FufuMail 的诞生

阿里邮箱免费版虽然能够正常收发邮件，却存在无法定制登录页面、不支持自动邮件转发等功能限制。

但经过一番研究，我发现阿里邮箱依然开放了 IMAP 和 SMTP 标准邮件协议。

换句话说，部分功能只是阿里云没有给免费版提供，而我们完全可以自行开发，在加上现在AI这么好用。

既然如此，为什么不自己写一个 Webmail 呢？

于是我跟 ChatGPT 一拍即合，FufuMail 正式立项，采用 Spring Boot 作为后端，Next.js + TypeScript 作为前端，通过标准邮件协议与阿里邮箱通信。

```mermaid
flowchart LR
    A[Next.js] --> B[Spring Boot]
    B <-->|IMAPS / SMTPS| C[阿里邮箱]
```

阿里云负责底层邮件的存储、接收与投递，FufuMail 则负责上层的用户体验与功能。

## 从无到有

在 Codex 的协助下，完成了工程初始化与真实邮件协议测试，从身份认证、邮件管理、邮件收发，到前端界面与私有化部署，晚上十点全部完成。

随后，我又引入了邀请码注册机制，允许用户自定义登录密码，并在注册时一次性绑定第三方邮箱凭据，进一步改善了登录体验。

至此，FufuMail 已经成为一个真正能够独立运行的 Webmail 应用，而不再只是一个停留在纸面上的构想。

## 写在最后

如果当初能够顺利注册那个 Gmail 账号，那我想我一定会非常开心。

不过现在的情况，是另一种开心。

我不仅拥有了自己的邮箱，还开发了一套对应的邮件管理系统。

一个小小的拼写错误，竟然成了这一切的源头。

而驱使我完成这些事情的，仅仅是因为一份喜欢芙宁娜。

如果人生也是一段程序，那么这一次，异常处理分支似乎比预期的更加精彩。