# DreamPixel 应用中心返回

此功能需要同时部署 DreamPixel 与 VERT 的改动。

1. DreamPixel 应用中心为当前标签页生成 UUID，并监听对应的 BroadcastChannel。
2. 打开 VERT 时，在链接中添加 `app_center_return`，其值为 `https://example.com/apps/return?source=<UUID>`。
3. VERT 将经过校验的返回地址保存在当前标签页的 sessionStorage 中，并从地址栏移除该参数。刷新和站内导航后仍可返回。
4. 点击小房子后，VERT 在当前标签页导航到返回地址。返回页与原应用中心同源，可以发送返回请求。
5. 原应用中心收到请求后尝试获得焦点；只有确认页面可见且获得焦点，才回应返回页。返回页收到对应请求的回应后尝试关闭自身。
6. 原应用中心已关闭、浏览器阻止切换、通信不可用或关闭失败时，当前标签页显示应用中心。直接访问 VERT、没有打开标记时，也在当前页进入应用中心。

这只联系打开该 VERT 的应用中心标签页，不会枚举浏览器中其他网页。保留 `noopener noreferrer` 与 VERT 的 COOP/COEP 设置，不依赖 `window.opener`，不降低文件转换所需的隔离保护。

线上只允许返回 `https://example.com/apps/return`，拒绝其他来源、其他路径和无效标记。本机联调时，localhost/127.0.0.1 上的 VERT 可使用本机应用中心。

## 验证

- VERT：`node --test tests/app-center.test.mjs` 和 `npm run check`。
- DreamPixel：`node --test apps/web/lib/app-center-return.test.mjs` 和 `npm run lint --workspace @dreampixel/web`。
- 浏览器：从应用中心打开 VERT 后返回；关闭原应用中心、刷新 VERT 后返回；直接打开 VERT 并通过移动端菜单返回。
