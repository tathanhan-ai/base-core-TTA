# Shared Packages Guide

Các package trong thư mục này chứa code dùng chung. Chỉ đưa một phần vào package khi
ít nhất hai dự án/service cần cùng contract hoặc cùng hành vi ổn định.

## Danh sách package

| Package | Trạng thái | Cách dùng |
| --- | --- | --- |
| `@internal/backend-core` | Functional | Bootstrap Express, Mongo, errors, validation, pagination |
| `@internal/contracts` | Functional một phần | Type chung và auth contract |
| `@internal/api-client` | Functional cho auth | Fetch client và `createAuthClient` |
| `@internal/web-auth` | Functional | Access/refresh token store cho web |
| `@internal/platform-config` | Schema helper | Type và kiểm tra feature trong project config |
| `@internal/admin-kit` | Partial | Thành phần admin đang được tổng quát hóa |
| `@internal/i18n` | Basic | Language type và text fallback |
| `@internal/ui` | Scaffold | Chưa có shared design system chính thức |

## Cài đặt trong workspace

Root `package.json` khai báo npm workspaces:

```json
{
  "workspaces": ["services/*", "packages/*"]
}
```

Chạy một lần tại root:

```powershell
npm install
npm run check
```

Service nội bộ tham chiếu package bằng dependency local, ví dụ:

```json
{
  "dependencies": {
    "@internal/backend-core": "file:../../packages/backend-core"
  }
}
```

## Kế thừa auth trong frontend

```ts
import { createApiClient, createAuthClient } from "@internal/api-client";
import { createBrowserTokenStore } from "@internal/web-auth";

const tokenStore = createBrowserTokenStore("access_token", window.localStorage);

const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL!,
  tokenStore,
  onUnauthorized: () => {
    window.location.href = "/login";
  },
});

export const auth = createAuthClient(api, tokenStore);
```

Ví dụ sử dụng:

```ts
await auth.login({ email, password });
const currentUser = await auth.me();
await auth.refresh();
await auth.logout();
```

Token store tự lưu cả access token và refresh token. Ứng dụng vẫn phải quyết định
cách điều hướng, bảo vệ route và xóa client state sau logout.

## Kế thừa contract

Không tự định nghĩa lại response ở từng frontend:

```ts
import type { AuthSession, LoginRequest, SafeUser } from "@internal/contracts";
```

Khi API thay đổi tương thích, cập nhật contract v1. Chỉ tạo v2 khi request/response có
breaking change thật và gateway expose prefix mới.

## Kế thừa project config

```ts
import { isFeatureEnabled, type ProjectConfig } from "@internal/platform-config";

const enabled = isFeatureEnabled(config as ProjectConfig, "auth");
```

`platform-config` hiện không đọc file, validate JSON runtime hoặc điều khiển Docker.
Project tự import/đọc JSON rồi dùng helper; phần deployment vẫn cấu hình qua env/Compose.

## Tạo package dùng chung mới

1. Xác nhận có ít nhất hai consumer thật.
2. Tạo `packages/<name>/package.json` với tên `@internal/<name>`.
3. Export public API từ `src/index.ts` hoặc `src/index.js`.
4. Không export file nội bộ chỉ để consumer import tắt.
5. Thêm dependency local vào consumer.
6. Mở rộng `tsconfig.packages.json` nếu package dùng TypeScript.
7. Chạy `npm install` và `npm run check`.

Không đưa branding, model domain hoặc endpoint riêng của một dự án vào shared package.

## Dùng package từ repo khác

`file:` chỉ phù hợp khi consumer nằm cùng checkout. Các package hiện có
`"private": true`, nên muốn dùng từ repo độc lập phải chọn một trong:

1. Bỏ cờ private, đặt version rồi publish lên private npm registry.
2. Dùng Git dependency được pin bằng tag/commit.
3. Đóng gói bằng `npm pack` và lưu artifact theo version.

Không trỏ production vào đường dẫn tuyệt đối như `D:\microservices\packages\...`.
