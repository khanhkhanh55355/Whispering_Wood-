import { analyticsFixture } from './analytics.fixture';
import type { AnalyticsRange } from '../../src/types/admin.types';
import { assertPolish } from './polish.assertions';
﻿import { test, expect, type Page } from "./security.fixture";
const order = {
  id: "order-1",
  orderCode: "WW26120901",
  customerName: "Minh Anh",
  customerPhone: "0909123456",
  province: "TP.HCM",
  district: "Quận 1",
  ward: "Phường 1",
  street: "12 Đường Rừng",
  shippingMethod: "SPX_STANDARD",
  status: "PAID",
  paymentStatus: "PAID",
  subtotal: 100000,
  finalAmount: 100000,
  pointsUsed: 5000,
  isFreeShipApplied: true,
  items: [
    {
      id: "item",
      productTitle: "Moon Tarot",
      variantName: "Standard",
      quantity: 2,
      unitPrice: 50000,
    },
  ],
  createdAt: "2026-12-09T00:00:00Z",
};
const setting = {
  id: "settings",
  reservationMinutes: 10,
  isMaintenanceMode: false,
  maintenanceMessage: null,
  holidayDates: [],
  shopBirthdayMonth: 12,
  shopBirthdayDay: 29,
  birthdayUserOffer: null,
  birthdayShopOffer: null,
  maxOrderDiscountPercent: null,
  updatedAt: "2026-12-09T00:00:00Z",
};
type Call = { path: string; method: string; body: Record<string, unknown> };
async function mock(
  page: Page,
  role: "ADMIN" | "STAFF" | "MEMBER" | "GUEST",
  options: { status?: string; mustChange?: boolean; forbidden?: boolean; analytics?: "empty" | "error" } = {},
) {
  const calls: Call[] = [];
  let user = {
    id: "user",
    role,
    fullName: "Operator",
    email: "operator@example.test",
    preferredLocale: "vi",
    mustChangePassword: options.mustChange ?? false,
  };
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/v1", "");
    const method = req.method();
    const headers = {
      "access-control-allow-origin": req.headers()["origin"] || "http://127.0.0.1:3100",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    };
    if (method === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    let body: Record<string, unknown> = {};
    if (req.headers()["content-type"]?.includes("json"))
      body = req.postDataJSON() ?? {};
    calls.push({ path, method, body });
    if (path === "/auth/session" && role === "GUEST") {
      await route.fulfill({ status: 200, headers, json: { success: true, data: null } });
      return;
    }
    if (path === "/me" && role === "GUEST") {
      await route.fulfill({
        status: 401,
        headers,
        json: {
          success: false,
          error: { code: "AUTH_REQUIRED", message: "Login" },
        },
      });
      return;
    }
    if (options.forbidden && path.endsWith("/confirm")) {
      await route.fulfill({
        status: 403,
        headers,
        json: {
          success: false,
          error: { code: "AUTH_FORBIDDEN", message: "No permission" },
        },
      });
      return;
    }
    if (path === "/admin/analytics" && options.analytics === "error") {
      await route.fulfill({ status: 500, headers, json: { success: false, error: { code: "SERVER_ERROR", message: "Failed" } } });
      return;
    }
    let data: unknown = [];
    let meta = { page: 1, limit: 24, total: 0 };
    if (path === "/me" || path === "/auth/session") data = user;
    else if (path === "/auth/admin/login") data = { user, accessToken: "mock" };
    else if (path === "/auth/change-password") {
      user = { ...user, mustChangePassword: false };
      data = { user, accessToken: "mock" };
    } else if (path === "/admin/dashboard")
      data = {
        netRevenue: 123456789,
        netBankCash: 123456789,
        totalOrders: 1,
        cancelledOrders: 0,
        refundedOrders: 0,
        cancellationRate: 0,
        refundRate: 0,
        unmatchedPayments: 1,
        lowStock: [],
        lowStockCount: 0,
        lateOrders: [],
        lateOrdersCount: 0,
      };
    else if (path === "/admin/analytics") {
      const sp = new URL(req.url()).searchParams;
      const year = sp.get('year');
      const from = sp.get('from');
      const to = sp.get('to');
      data = analyticsFixture(
        year ? { year: Number(year) } : from && to ? { from, to } : { range: (sp.get('range') || '30d') as AnalyticsRange },
        options.analytics === 'empty',
      );
    }
    else if (path === "/staff/dashboard")
      data = {
        awaitingConfirmation: 1,
        lateOrders: 0,
        openLiveChats: 1,
        openTickets: 0,
      };
    else if (path === "/staff/orders" || path === "/admin/orders") {
      const qParam = (new URL(req.url()).searchParams.get("q") ?? "").trim().toLowerCase();
      const baseRow = { ...order, status: options.status ?? "PAID" };
      const matched = !qParam || `${baseRow.orderCode} ${baseRow.customerName} ${baseRow.customerPhone}`.toLowerCase().includes(qParam);
      const rows = matched ? [baseRow] : [];
      data = rows;
      meta.total = rows.length;
    } else if (path.endsWith("/finance"))
      data = {
        actualPaid: 120000,
        totalRefunded: 10000,
        refundableAmount: 110000,
        returnedPoints: 0,
      };
    else if (path === "/admin/settings") data = setting;
    else if (path === "/admin/categories")
      data = [{ id: "cat", code: "TAROT" }];
    else if (path === "/admin/products" && method === "POST")
      data = {
        ...body,
        id: "created",
        variants: [],
        translations: [],
        media: [],
        updatedAt: "2026-12-09T00:00:00Z",
      };
    else if (path === "/admin/inventory/import-excel")
      data = {
        dryRun: true,
        errors: [],
        changes: [
          {
            row: 2,
            sku: "MOON-01",
            beforeStock: 2,
            afterStock: 3,
            beforePrice: 50000,
            afterPrice: 50000,
            isNew: false,
          },
        ],
        imported: 1,
      };
    else if (path === "/staff/inventory/status") {
      data = [
        {
          id: "v",
          sku: "MOON-01",
          product: { titleVi: "Moon Tarot" },
          nameVi: "Standard",
          stockQuantity: 3,
          stockMode: "IN_STOCK",
          etaText: "Có sẵn",
        },
      ];
      meta.total = 1;
    } else if (path === "/admin/sepay/unmatched") {
      data = [
        {
          id: "payment",
          status: "UNMATCHED",
          sepayTxId: "SP-1",
          amount: 100000,
          content: "WW missing",
          receivedAt: "2026-12-09T00:00:00Z",
          rawPayload: { id: 1 },
        },
      ];
      meta.total = 1;
    } else if (path === "/staff/support/conversations") {
      data = [
        {
          id: "conv",
          type: "ORDER_TICKET",
          ticketCode: "TK-01",
          status: "OPEN",
          displayName: "Minh Anh",
          subject: "Hỏi đơn",
          order: { orderCode: order.orderCode },
          customer: { id: "member" },
          isTicketWindowOpen: false,
        },
      ];
      meta.total = 1;
    } else if (path === "/staff/support/conversations/conv/context")
      data = { conversationId: 'conv', participantType: 'MEMBER', customer: null, guestContact: null, totalOrders: 0, totalSpent: 0, recentOrders: [] };
    else if (path === "/staff/support/conversations/conv/messages")
      data =
        method === "GET"
          ? [
              {
                id: "msg",
                senderType: "CUSTOMER",
                body: "Xin hỗ trợ",
                attachments: Array.from(
                  { length: 10 },
                  (_, i) => `https://res.cloudinary.com/demo/${i}.png`,
                ),
                createdAt: "2026-12-09T00:00:00Z",
              },
            ]
          : { id: "reply" };
    await route.fulfill({ headers, json: { success: true, data, meta } });
  });
  return calls;
}
test("guest redirects and Member cannot render ERP data", async ({ page }) => {
  await mock(page, "GUEST");
  await page.goto("/admin");
  await expect(page).toHaveURL(/admin\/dang-nhap/);
  await expect(
    page.getByRole("heading", { name: "Đăng nhập quản lý shop" }),
  ).toBeVisible();
  await page.unrouteAll();
  const calls = await mock(page, "MEMBER");
  await page.goto("/admin/don-hang");
  await expect(
    page.getByRole("heading", { name: "Khu vực dành cho nhân viên" }),
  ).toBeVisible();
  expect(
    calls.some(
      (c) => c.path.startsWith("/admin/") || c.path.startsWith("/staff/"),
    ),
  ).toBe(false);
});
test("internal login rejects Member and forces first password change for Staff", async ({
  page,
}) => {
  await mock(page, "MEMBER");
  await page.goto("/admin/dang-nhap");
  await page.getByLabel("Email nhân viên").fill("member@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Password123");
  await page.getByRole("button", { name: "Đăng nhập quản lý" }).click();
  await expect(
    page.getByText("Vui lòng dùng tài khoản nhân viên để đăng nhập tại đây."),
  ).toBeVisible();
  await page.unrouteAll();
  const calls = await mock(page, "STAFF", { mustChange: true });
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Đặt mật khẩu riêng" }),
  ).toBeVisible();
  await page.getByLabel("Mật khẩu hiện tại").fill("Password123");
  await page.getByLabel("Mật khẩu mới").fill("NewPassword456");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  expect(calls.some((c) => c.path === "/auth/change-password")).toBe(true);
});
test("Staff sees operational KPI only and read-only inventory; direct Admin URL is blocked", async ({
  page,
}) => {
  const calls = await mock(page, "STAFF");
  await page.goto("/admin");
  await expect(page.getByText("Chờ xác nhận", { exact: true })).toBeVisible();
  await expect(page.getByText("Doanh thu thuần toàn kỳ")).toHaveCount(0);
  await page.goto("/admin/san-pham");
  await expect(page.getByText("MOON-01", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập kho từ Excel" })).toHaveCount(
    0,
  );
  await page.goto("/admin/tai-khoan");
  await expect(page.getByText("Chỉ dành cho chủ shop")).toBeVisible();
  await page.goto("/admin/cai-dat");
  await expect(page.getByText("Chỉ dành cho chủ shop")).toBeVisible();
  expect(calls.some((c) => c.path.startsWith("/admin/"))).toBe(false);
});
test("shipping assist requires reason and sends only whitelisted fields", async ({
  page,
}) => {
  const calls = await mock(page, "STAFF");
  await page.goto("/admin/don-hang");
  await page.getByRole("button", { name: "Chi tiết & thao tác" }).click();
  await page.getByRole("button", { name: "Sửa thông tin trước khi giao" }).click();
  await page.getByLabel("Địa chỉ", { exact: true }).fill("24 Đường Mới");
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  expect(calls.filter((c) => c.path.endsWith("/shipping-info"))).toHaveLength(
    0,
  );
  await page
    .getByLabel("Lý do thực hiện")
    .fill("Khách yêu cầu đổi địa chỉ");
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect
    .poll(
      () => calls.find((c) => c.path.endsWith("/shipping-info"))?.body.reason,
    )
    .toBe("Khách yêu cầu đổi địa chỉ");
  expect(
    calls.find((c) => c.path.endsWith("/shipping-info"))?.body,
  ).not.toHaveProperty("finalAmount");
});
test("SPX preview encodes tracking and submit calls Staff tracking endpoint", async ({
  page,
}) => {
  const calls = await mock(page, "STAFF", { status: "PACKING" });
  await page.goto("/admin/don-hang");
  await page.getByRole("button", { name: "Chi tiết & thao tác" }).click();
  await page.getByLabel("Mã vận đơn SPX").fill("SPX A&B");
  await expect(
    page.getByRole("link", { name: "Xem trang theo dõi đơn" }),
  ).toHaveAttribute("href", "https://spx.vn/track?trackingNumber=SPX%20A%26B");
  await page.getByRole("button", { name: "Lưu mã vận đơn & gửi email" }).click();
  await expect
    .poll(
      () => calls.find((c) => c.path.endsWith("/tracking"))?.body.trackingCode,
    )
    .toBe("SPX A&B");
});
test("backend 403 routes to forbidden page", async ({ page }) => {
  await mock(page, "STAFF", { forbidden: true });
  await page.goto("/admin/don-hang");
  await page.getByRole("button", { name: "Chi tiết & thao tác" }).click();
  await page.getByRole("button", { name: "Xác nhận đơn", exact: true }).click();
  await expect(page).toHaveURL(/\/forbidden/);
});
test("Admin refunds full remaining bank amount with proportional points preview", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/don-hang");
  await page.getByRole("button", { name: "Chi tiết & thao tác" }).click();
  await page.getByRole("button", { name: "Ghi nhận hoàn tiền" }).click();
  await page.getByRole("button", { name: "Hoàn toàn bộ phần còn lại" }).click();
  await expect(page.getByLabel("Số tiền đã hoàn (VNĐ)")).toHaveValue("110000");
  await expect(page.getByText(/Dự kiến trả thêm 5000 điểm/)).toBeVisible();
  await page.getByLabel("Mã tham chiếu ngân hàng").fill("REF123");
  await page.getByLabel("Lý do thực hiện").fill("Hoàn theo yêu cầu");
  await page.getByRole("button", { name: "Xác nhận lưu" }).click();
  await expect
    .poll(() => calls.find((c) => c.path.endsWith("/refund"))?.body.amount)
    .toBe(110000);
  expect(calls.some((c) => c.path.startsWith("/staff/"))).toBe(false);
});
test("Excel requires dry-run and invalidates preview when the selected file changes", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/san-pham");
  await page.getByRole("button", { name: "Nhập kho từ Excel", exact: true }).click();
  await page.getByLabel("Tệp .xlsx / .csv").setInputFiles({
    name: "inventory.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("sku,stockQuantity\nMOON-01,3"),
  });
  await expect(page.getByRole("button", { name: "Lưu thay đổi kho" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Kiểm tra bảng nhập" }).click();
  await expect(
    page.getByRole("button", { name: "Lưu thay đổi kho" }),
  ).toBeEnabled();
  await page.getByLabel("Tệp .xlsx / .csv").setInputFiles({
    name: "other.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("sku,stockQuantity\nMOON-01,-1"),
  });
  await expect(page.getByRole("button", { name: "Lưu thay đổi kho" })).toHaveCount(
    0,
  );
  expect(calls.filter((c) => c.path.endsWith("/import-excel"))).toHaveLength(1);
});
test("manual payment matching requires order code and audit reason", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/doi-soat");
  await page.getByRole("button", { name: "Ghép với đơn hàng" }).click();
  await page.getByLabel("Mã đơn cần ghép").fill(order.orderCode);
  await page
    .getByLabel("Lý do ghép thanh toán")
    .fill("Đối chiếu ngân hàng");
  await page.getByRole("button", { name: "Xác nhận ghép với đơn" }).click();
  await expect
    .poll(
      () =>
        calls.find(
          (c) => c.method === "POST" && c.path === "/admin/sepay/unmatched",
        )?.body.orderCode,
    )
    .toBe(order.orderCode);
});
test("existing Ticket remains replyable after 24h and eleventh attachment is blocked", async ({
  page,
}) => {
  const calls = await mock(page, "STAFF");
  await page.goto("/admin/ho-tro");
  await page.getByRole("button", { name: /TK-01/ }).click();
  await expect(page.getByText("Xin hỗ trợ", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Đính kèm · còn 0 tệp")).toBeDisabled();
  await page
    .getByLabel("Trả lời", { exact: true })
    .fill("Shop đã nhận thông tin.");
  await page.getByRole("button", { name: "Gửi trả lời" }).click();
  await expect
    .poll(
      () =>
        calls.find((c) => c.method === "POST" && c.path.endsWith("/messages"))
          ?.body.body,
    )
    .toBe("Shop đã nhận thông tin.");
});
test('ERP reconciliation action stays reachable by scrolling its table at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 812 });
  await mock(page, 'ADMIN');
  await page.goto('/admin/doi-soat');
  const table = page.locator('.erp-table-wrap').first();
  await expect(table).toBeVisible();
  const box = (await table.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await table.getByRole('button', { name: /Ghép với đơn hàng/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

for (const width of [320, 768, 1280])
  test(`Admin ERP themes, routes and viewport ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, "ADMIN");
    test.setTimeout(480000);
    for (const path of [
      "/admin",
      "/admin/don-hang",
      "/admin/san-pham",
      "/admin/khuyen-mai",
      "/admin/doi-soat",
      "/admin/tai-khoan",
      "/admin/ho-tro",
      "/admin/cai-dat",
    ]) {
      await page.goto(path);
      await expect(page.locator("#erp-main h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(page.locator("canvas")).toHaveCount(0);
      for (const locale of ['vi', 'en', 'zh', 'ko']) {
        await page.locator('.erp-topbar .ww-locale').selectOption(locale);
        for (const theme of ['dark', 'light']) {
          if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.erp-topbar button[aria-pressed]').click();
          await assertPolish(page, locale === 'vi');
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          if (locale === 'vi') await page.screenshot({ path: `.next/test-results/3d-erp-${path.split('/').at(-1) || 'home'}-${width}-${theme}.png`, fullPage: true });
        }
      }
      await page.locator('.erp-topbar .ww-locale').selectOption('vi');
      if (await page.locator('html').getAttribute('data-theme') !== 'dark') await page.locator('.erp-topbar button[aria-pressed]').click();

    }
    if (width === 320) {
      const navigation = page.getByRole("navigation", {
        name: "Điều hướng quản lý",
      });
      await expect(navigation).toBeHidden();
      await page.getByRole("button", { name: "Menu quản lý", exact: true }).click();
      await expect(navigation).toBeVisible();
      await page.getByRole("button", { name: "Menu quản lý", exact: true }).click();
      await expect(navigation).toBeHidden();
    }
    await page.screenshot({
      path: `.next/erp-${width}-dark.png`,
      fullPage: true,
    });
    await page.getByRole("button", { name: "Chế độ sáng" }).click();
    expect(await page.locator("html").getAttribute("data-theme")).toBe("light");
    await page.screenshot({
      path: `.next/erp-${width}-light.png`,
      fullPage: true,
    });
  });

test("Admin creates a catalog draft through the typed product form", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/san-pham");
  await page
    .getByRole("button", { name: "Thêm sản phẩm", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Danh mục", exact: true })
    .selectOption("cat");
  await dialog.getByLabel("Tên tiếng Việt", { exact: true }).fill("Bài Mặt Trăng");
  await dialog.getByLabel("Tên tiếng Anh", { exact: true }).fill("Moon Tarot");
  await dialog
    .getByRole("button", { name: "Lưu sản phẩm", exact: true })
    .click();
  await expect
    .poll(
      () =>
        calls.find((c) => c.method === "POST" && c.path === "/admin/products")
          ?.body.titleVi,
    )
    .toBe("Bài Mặt Trăng");
  expect(
    calls.find((c) => c.method === "POST" && c.path === "/admin/products")?.body
      .isPublished,
  ).toBe(false);
  expect(calls.some((c) => c.path === "/admin/products/new")).toBe(false);
});

test("Policy editor preserves Vietnamese draft while switching to English", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/cai-dat");
  await page.getByRole("tab", { name: "Chính sách", exact: true }).click();
  await page.getByRole("button", { name: "Thêm trang chính sách" }).click();
  await page.getByLabel("Tiêu đề", { exact: true }).fill("Đổi trả");
  await page.getByLabel("Nội dung (hỗ trợ định dạng Markdown)").fill("Chủ shop nhập chính sách.");
  await page
    .locator("form").getByRole("combobox", { name: "Ngôn ngữ", exact: true })
    .selectOption("en");
  await page.getByLabel("Tiêu đề", { exact: true }).fill("Returns");
  await page.getByLabel("Nội dung (hỗ trợ định dạng Markdown)").fill("Shop policy.");
  await page
    .getByRole("button", { name: "Lưu chính sách", exact: true })
    .click();
  await expect
    .poll(
      () =>
        calls.find(
          (c) => c.method === "PUT" && c.path === "/admin/policies/doi-tra",
        )?.body.translations,
    )
    .toEqual([
      {
        locale: "vi",
        title: "Đổi trả",
        bodyMarkdown: "Chủ shop nhập chính sách.",
      },
      { locale: "en", title: "Returns", bodyMarkdown: "Shop policy." },
    ]);
});

test("Admin saves reservation bounds and nullable promotion cap", async ({
  page,
}) => {
  const calls = await mock(page, "ADMIN");
  await page.goto("/admin/cai-dat");
  await page.getByLabel("Thời gian giữ đơn chờ thanh toán (5–20 phút)").fill("21");
  await page.getByRole("button", { name: "Lưu cài đặt", exact: true }).click();
  expect(
    calls.some((c) => c.method === "PUT" && c.path === "/admin/settings"),
  ).toBe(false);
  await page.getByLabel("Thời gian giữ đơn chờ thanh toán (5–20 phút)").fill("15");
  await page.getByRole("button", { name: "Lưu cài đặt", exact: true }).click();
  await expect
    .poll(
      () =>
        calls.find((c) => c.method === "PUT" && c.path === "/admin/settings")
          ?.body.reservationMinutes,
    )
    .toBe(15);
  await page.goto("/admin/khuyen-mai");
  await page.getByRole("tab", { name: "Mức trần & Sinh nhật", exact: true }).click();
  await page
    .getByRole("button", { name: "Lưu mức trần", exact: true })
    .click();
  await expect
    .poll(
      () =>
        calls
          .filter((c) => c.method === "PUT" && c.path === "/admin/settings")
          .at(-1)?.body.maxOrderDiscountPercent,
    )
    .toBe(null);
});


test('catalog dialog close control follows each selected language', async ({ page }) => {
  await mock(page, 'ADMIN');
  await page.goto('/admin/san-pham');
  for (const [locale, add, close] of [['vi', 'Thêm sản phẩm', 'Đóng'], ['en', 'Add product', 'Close'], ['zh', '添加商品', '关闭'], ['ko', '상품 추가', '닫기']]) {
    await page.locator('.erp-topbar .ww-locale').selectOption(locale);
    await page.getByRole('button', { name: add, exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: close, exact: true }).click();
    await expect(dialog).not.toBeVisible();
  }
});

test('Staff inventory and support thread remain readable in all viewport and theme combinations', async ({ page }) => {
  test.setTimeout(180000);
  await mock(page, 'STAFF');
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/admin/don-hang', '/admin/san-pham', '/admin/ho-tro']) {
      await page.goto(path);
      await expect(page.locator('#erp-main h1')).toBeVisible();
      if (path.endsWith('ho-tro')) await page.getByRole('button', { name: /TK-01/ }).click();
      for (const locale of ['vi', 'en', 'zh', 'ko']) {
        await page.locator('.erp-topbar .ww-locale').selectOption(locale);
        for (const theme of ['dark', 'light']) {
          if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.erp-topbar button[aria-pressed]').click();
          await assertPolish(page, locale === 'vi');
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          if (locale === 'vi') await page.screenshot({ path: `.next/test-results/3d-staff-${path.split('/').at(-1)}-${width}-${theme}.png`, fullPage: true });
        }
      }
    }
  }
});

for (const width of [320, 1280]) {
  test(`P0 client search, mobile menu and opaque ERP modal at ${width}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await mock(page, 'ADMIN');
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin');
    await expect(page.locator('.erp-kpis')).toBeVisible();
    await expect(page.locator('#erp-search')).toHaveCount(0);
    await expect(page.locator('.erp-topbar .ww-locale-compact')).toBeVisible();
    await expect(page.locator('.erp-topbar button.ww-header-icon[aria-pressed]')).toBeVisible();
    await page.evaluate(() => { sessionStorage.setItem('p0', 'ok'); (window as unknown as { p0: string }).p0 = 'ok'; });
    if (width === 320) await page.locator('.erp-menu-toggle').click();
    await page.locator('#erp-navigation a[href="/admin/don-hang"]').click();
    await expect(page).toHaveURL(/\/admin\/don-hang/);
    const ordersSearch = page.getByRole('textbox', { name: 'Tìm mã đơn, tên, SĐT', exact: true });
    await ordersSearch.fill('missing');
    await expect(ordersSearch).toHaveValue('missing');
    await expect(page.getByText(order.orderCode, { exact: true })).toHaveCount(0);
    await ordersSearch.fill(order.orderCode);
    await expect(page.getByText(order.orderCode, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { p0: string }).p0)).toBe('ok');
    if (width === 320) await page.locator('.erp-menu-toggle').click();
    await page.locator('#erp-navigation a[href="/admin/san-pham"]').click();
    if (width === 320) await expect(page.locator('.erp-menu-toggle')).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('button', { name: 'Th\u00eam s\u1ea3n ph\u1ea9m', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAttribute('data-size', 'xl');
    for (const theme of ['dark', 'light']) {
      await page.locator('html').evaluate((el, value) => el.setAttribute('data-theme', value), theme);
      await expect.poll(() => dialog.evaluate(el => {
        const style = getComputedStyle(el);
        const probe = document.createElement('div'); el.append(probe);
        probe.style.background = 'var(--bg-surface)';
        const background = getComputedStyle(probe).backgroundColor; probe.remove();
        return { backgroundMatches: style.backgroundColor === background, background: style.backgroundColor, expectedBackground: background, backdropFilter: style.backdropFilter, borderRadius: style.borderRadius };
      })).toMatchObject({ backgroundMatches: true, backdropFilter: 'none', borderRadius: '0px' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const modalWidth = await dialog.evaluate(el => Math.round(el.getBoundingClientRect().width));
      if (width === 1280) expect(modalWidth).toBe(1040);
      else { expect(modalWidth).toBeLessThanOrEqual(width - 24); expect(modalWidth).toBeGreaterThanOrEqual(width - 48); }
      await page.screenshot({ path: `.next/test-results/p0-modal-${width}-${theme}.png` });
    }
    await page.keyboard.press('Escape');
    await page.goto('/admin/doi-soat');
    const payments = page.getByRole('button', { name: 'Thanh to\u00e1n \u0111\u00e3 kh\u1edbp', exact: true });
    const refunds = page.getByRole('button', { name: 'Giao d\u1ecbch ho\u00e0n ti\u1ec1n', exact: true });
    await expect(payments).toHaveAttribute('aria-pressed', 'true');
    await refunds.click();
    await expect(refunds).toHaveClass(/erp-selected/);
    await expect(payments).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });
}

test('P0 chat labels, scrolling and visibility polling share the staff dashboard', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const calls = await mock(page, 'STAFF');
  await page.goto('/admin');
  await expect(page.locator('.erp-kpis')).toBeVisible();
  expect(calls.filter(c => c.path === '/staff/dashboard')).toHaveLength(1);
  await page.goto('/admin/ho-tro');
  let count = 20;
  let messageCalls = 0;
  await page.route('**/staff/support/conversations/conv/messages*', route => {
    messageCalls++;
    return route.fulfill({ headers: { 'access-control-allow-origin': route.request().headers()['origin'] || 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' }, json: { success: true, data: Array.from({ length: count }, (_, i) => ({ id: `m-${i}`, senderType: i % 2 ? 'STAFF' : 'CUSTOMER', body: `Message ${i}`, createdAt: '2026-12-09T00:00:00Z', attachments: [] })), meta: { total: count } } });
  });
  await page.getByRole('button', { name: /TK-01/ }).click();
  const messages = page.locator('.erp-messages');
  await expect(messages.locator('article')).toHaveCount(20);
  for (const [locale, customer] of [['vi', 'Kh\u00e1ch h\u00e0ng'], ['en', 'Customer'], ['zh', '\u5ba2\u6237'], ['ko', '\uace0\uac1d']]) {
    await page.locator('.erp-topbar .ww-locale').selectOption(locale);
    await expect(messages.locator('[data-sender="CUSTOMER"]').first()).toContainText(customer);
  }
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['dark', 'light']) {
      await page.locator('html').evaluate((el, value) => el.setAttribute('data-theme', value), theme);
      expect(await messages.locator('[data-sender="CUSTOMER"]').first().evaluate(el => getComputedStyle(el).justifySelf)).toBe('start');
      expect(await messages.locator('[data-sender="STAFF"]').first().evaluate(el => getComputedStyle(el).justifySelf)).toBe('end');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.screenshot({ path: `.next/test-results/p0-chat-${width}-${theme}.png`, fullPage: true });
    }
  }
  expect(await messages.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
  await page.clock.install();
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  const before = calls.length, beforeMessages = messageCalls;
  await page.clock.runFor(16000);
  expect(calls.length).toBe(before);
  expect(messageCalls).toBe(beforeMessages);
  count = 21;
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(messages.locator('article')).toHaveCount(21);
  expect(await messages.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(2);
  expect(errors).toEqual([]);
});

test('P0 Excel shows cleaned row errors with an empty-message fallback', async ({ page }) => {
  await mock(page, 'ADMIN');
  await page.route('**/admin/inventory/import-excel*', route => route.request().method() === 'OPTIONS' ? route.fallback() : route.fulfill({
    headers: { 'access-control-allow-origin': route.request().headers()['origin'] || 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' },
    json: { success: true, data: { dryRun: true, changes: [], imported: 0, errors: [{ row: 2, field: 'sku', issue: '<b>Duplicate SKU</b>\u0000' }, { row: 3, field: 'price', issue: '  ' }] } },
  }));
  await page.goto('/admin/san-pham');
  await page.getByRole('button', { name: 'Nh\u1eadp kho t\u1eeb Excel', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAttribute('data-size', 'lg');
  await dialog.locator('input[type=file]').setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from('sku,stock\nMOON-01,1') });
  await dialog.getByRole('button', { name: /Ki\u1ec3m tra/ }).click();
  await expect(dialog.locator('.ww-error').nth(0)).toContainText('Duplicate SKU');
  await expect(dialog.locator('.ww-error').nth(0).locator('b')).toHaveCount(0);
  await expect(dialog.locator('.ww-error').nth(1)).not.toHaveText(/:\s*$/);
});

test('Admin analytics ranges, keyboard details and no duplicate summary on reconciliation', async ({ page }) => {
  await mock(page, 'ADMIN');
  await page.goto('/admin');
  await expect(page.locator('#erp-main > .erp-heading a')).toHaveCount(0);
  const analytics = page.getByRole('region', { name: 'Thống kê & phân tích' });
  await expect(analytics.locator('.erp-tab')).toHaveCount(0);
  await expect(analytics.locator('.analytics-svg path.analytics-line')).toHaveCount(1);
  await expect(analytics.locator('.analytics-svg rect.analytics-point')).toHaveCount(12);
  await expect(analytics.locator('.analytics-hit')).toHaveCount(12);
  await analytics.getByRole('button', { name: 'Số đơn', exact: true }).click();
  await expect(analytics.getByRole('button', { name: 'Số đơn', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await analytics.getByRole('button', { name: 'Doanh thu thuần', exact: true }).click();
  await expect(analytics.getByRole('button', { name: 'Doanh thu thuần', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await analytics.locator('.analytics-hit').first().focus();
  await expect(analytics.locator('.analytics-tooltip')).toContainText('100.000');
  await analytics.locator('.analytics-hit').nth(1).press('Enter');
  await expect(analytics.locator('.analytics-tooltip')).toContainText('200.000');
  await expect(analytics.locator('.analytics-products li')).toHaveCount(6);
  await expect(analytics.locator('.analytics-low-stock')).toHaveCount(3);

  // Select historical year (12 months) and custom date range
  await analytics.getByLabel('Năm', { exact: true }).selectOption('2025');
  await expect(analytics.locator('.analytics-hit')).toHaveCount(12);
  await analytics.getByLabel('Từ ngày', { exact: true }).fill('2025-06-01');
  await analytics.getByLabel('Đến ngày', { exact: true }).fill('2025-06-10');
  await analytics.getByRole('button', { name: 'Xem báo cáo', exact: true }).click();
  await expect(analytics.locator('.analytics-hit')).toHaveCount(10);
  await expect(analytics.getByRole('button', { name: 'Xuất báo cáo (CSV)', exact: true })).toBeEnabled();

  await page.goto('/admin/doi-soat');
  await expect(page.locator('.erp-analytics')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tải báo cáo toàn kỳ (CSV)', exact: true })).toBeVisible();
});

for (const [width, theme] of [[1280, 'dark'], [320, 'light']] as const) {
  test(`Analytics visual inspection ${width}px ${theme} and all locales`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, 'ADMIN');
    await page.goto('/admin');
    await expect(page.locator('.analytics-hit')).toHaveCount(12);
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('.erp-topbar button[aria-pressed]').click();
    for (const locale of ['vi', 'en', 'zh', 'ko']) {
      await page.locator('.erp-topbar .ww-locale').selectOption(locale);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(page.locator('.erp-analytics')).not.toContainText('analytics_');
    }
    await page.locator('.erp-topbar .ww-locale').selectOption('vi');
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.screenshot({ path: `.impeccable/review/analytics-${width}-${theme}.png`, fullPage: true });
  });
}

test('Analytics empty and error states keep the period controls available', async ({ page }) => {
  await mock(page, 'ADMIN', { analytics: 'empty' });
  await page.goto('/admin');
  await expect(page.getByText('Kỳ này chưa có đơn hàng.', { exact: false })).toBeVisible();
  await expect(page.locator('.analytics-hit')).toHaveCount(12);
  await page.unrouteAll();
  await mock(page, 'ADMIN', { analytics: 'error' });
  await page.goto('/admin');
  await expect(page.locator('.erp-analytics [role="alert"]')).toBeVisible();
  await expect(page.locator('.erp-analytics').getByRole('button', { name: 'Thử lại' })).toBeVisible();
  await expect(page.locator('.erp-analytics').getByLabel('Năm', { exact: true })).toBeVisible();
  await expect(page.locator('.erp-analytics').getByRole('button', { name: 'Xem báo cáo', exact: true })).toBeVisible();
});
test('Analytics loading resolves into the selected period without showing stale figures', async ({ page }) => {
  await mock(page, 'ADMIN');
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/v1/admin/analytics?*', async route => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    await pending;
    await route.fulfill({ headers: { 'access-control-allow-origin': route.request().headers()['origin'] || 'http://127.0.0.1:3100', 'access-control-allow-credentials': 'true' }, json: { success: true, data: analyticsFixture({ year: 2026 }) } });
  });
  await page.goto('/admin');
  await expect(page.locator('.erp-analytics [role="status"]')).toBeVisible();
  await expect(page.locator('.analytics-summary')).toHaveCount(0);
  release();
  await expect(page.locator('.analytics-hit')).toHaveCount(12);
});

test('ERP visual hierarchy: semantic KPI links, alerts, sidebar badges, StatusBadge and visual capture', async ({ page }) => {
  await mock(page, 'ADMIN');
  await page.route('**/api/v1/admin/dashboard', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    await route.fulfill({
      headers: {
        'access-control-allow-origin': route.request().headers()['origin'] || 'http://127.0.0.1:3100',
        'access-control-allow-credentials': 'true',
      },
      json: {
        success: true,
        data: {
          netRevenue: 123456789,
          netBankCash: 123456789,
          totalOrders: 12,
          cancelledOrders: 1,
          refundedOrders: 0,
          cancellationRate: 0.08,
          refundRate: 0,
          unmatchedPayments: 2,
          lowStock: [
            { id: 'v1', sku: 'MOON-01', nameVi: 'Moon Tarot · Tiêu chuẩn', stockQuantity: 1, lowStockThreshold: 3 },
            { id: 'v2', sku: 'STAR-02', nameVi: 'Star Oracle · Sưu tầm', stockQuantity: 0, lowStockThreshold: 2 },
          ],
          lowStockCount: 2,
          lateOrders: [
            { id: 'o1', orderCode: 'WW26120901', status: 'WAITING_RESTOCK', expectedEtaDate: '2026-12-08T00:00:00Z', expectedEtaText: '10–14 ngày' },
          ],
          lateOrdersCount: 24,
        },
      },
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin');
  await expect(page.locator('.erp-kpis .erp-kpi-card')).toHaveCount(5);
  await expect(page.locator('#erp-main .erp-table-wrap')).toHaveCount(0);
  await expect(page.locator('.erp-kpi-card[href="/admin/don-hang?status=PAID"]')).toHaveAttribute('data-tone', 'gold');
  await expect(page.locator('.erp-kpi-card[href="/admin/doi-soat"]').nth(1)).toHaveAttribute('data-tone', 'error');
  await expect(page.locator('.erp-kpi-card[href="/admin/san-pham"]')).toHaveAttribute('data-tone', 'rose');
  await expect(page.locator('.erp-kpi-card[href="/admin/don-hang?overdueEta=true"]')).toHaveAttribute('data-tone', 'error');
  await expect(page.locator('.erp-kpi-card[href="/admin/don-hang?overdueEta=true"] .erp-kpi-value')).toHaveText('24');
  await expect(page.locator('.erp-kpis')).not.toContainText('tối đa 20');

  // Alert panels render lowStock and lateOrders
  const alerts = page.locator('.erp-alerts');
  await expect(alerts).toContainText('MOON-01');
  await expect(alerts).toContainText('Tồn 1 (≤ 3)');
  await expect(alerts).toContainText('WW26120901');
  await expect(alerts).toContainText('10–14 ngày');

  // Sidebar count badges for Admin (02, 04, 06)
  await expect(page.locator('#erp-navigation a[href="/admin/don-hang"] .erp-nav-badge')).toHaveText('1');
  await expect(page.locator('#erp-navigation a[href="/admin/san-pham"] .erp-nav-badge')).toHaveText('2');
  await expect(page.locator('#erp-navigation a[href="/admin/doi-soat"] .erp-nav-badge')).toHaveText('2');

  // StatusBadge geometry (6px dot, 0px badge radius)
  const badgeStyle = await page.locator('.erp-status-badge').first().evaluate((el) => {
    const style = getComputedStyle(el);
    const dot = getComputedStyle(el.querySelector('.erp-status-dot')!);
    return { radius: style.borderRadius, dotWidth: dot.width, dotHeight: dot.height };
  });
  expect(badgeStyle).toEqual({ radius: '0px', dotWidth: '6px', dotHeight: '6px' });

  await assertPolish(page, false);
  await page.screenshot({ path: '.next/test-results/erp-hierarchy-1280-dark.png', fullPage: true });

  // Mobile 320px Light visual check (no horizontal overflow)
  await page.setViewportSize({ width: 320, height: 900 });
  if (await page.locator('html').getAttribute('data-theme') !== 'light') {
    await page.locator('.erp-topbar button[aria-pressed]').click();
  }
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await assertPolish(page, false);
  await page.screenshot({ path: '.next/test-results/erp-hierarchy-320-light.png', fullPage: true });

  // KPI link navigates with query filter synced to OrdersPage and aligns Refresh button with inputs
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('.erp-kpi-card[href="/admin/don-hang?status=PAID"]').click();
  await expect(page).toHaveURL(/\/admin\/don-hang\?status=PAID/);
  await expect(page.locator('#erp-main select').first()).toHaveValue('PAID');
  const filterInputBox = (await page.locator('.erp-filter-bar input.ww-input:not([type=date])').boundingBox())!;
  const refreshBtnBox = (await page.locator('.erp-filter-bar').getByRole('button', { name: 'Làm mới', exact: true }).boundingBox())!;
  expect(Math.abs(refreshBtnBox.y - filterInputBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs((refreshBtnBox.y + refreshBtnBox.height) - (filterInputBox.y + filterInputBox.height))).toBeLessThanOrEqual(1);

  // Staff KPI #5 & sidebar badges (no orders table duplicated on dashboard)
  await page.unrouteAll();
  const staffCalls = await mock(page, 'STAFF');
  await page.goto('/admin');
  await expect(page.getByText('Tổng việc cần xử lý', { exact: true })).toBeVisible();
  await expect(page.locator('#erp-main .erp-table-wrap')).toHaveCount(0);
  await expect(page.getByText('Quyền vận hành', { exact: true })).toHaveCount(0);
  await expect(page.locator('#erp-navigation a[href="/admin/don-hang"] .erp-nav-badge')).toHaveText('1');
  await expect(page.locator('#erp-navigation a[href="/admin/ho-tro"] .erp-nav-badge')).toHaveText('1');
  await page.locator('.erp-kpi-card[href="/admin/ho-tro?type=LIVE_CHAT"]').click();
  await expect(page).toHaveURL(/\/admin\/ho-tro\?type=LIVE_CHAT/);
  await expect(page.locator('#erp-main select').first()).toHaveValue('LIVE_CHAT');
  expect(staffCalls.some((c) => c.path.startsWith('/admin/'))).toBe(false);
});

test('ERP tabs lazy-load with URL persistence and ProductEditor 4-tab flow with media gallery and unsaved guard', async ({ page }) => {
  const calls = await mock(page, 'ADMIN');
  const productId = '11111111-1111-4111-8111-111111111111';
  const variantA = '22222222-2222-4222-8222-222222222222';
  const variantB = '33333333-3333-4333-8333-333333333333';
  let productDetail = {
    id: productId,
    categoryId: 'cat',
    slug: 'moon-tarot',
    titleVi: 'Bài Mặt Trăng',
    titleEn: 'Moon Tarot',
    originCountry: 'US',
    tarotSystem: 'RWS',
    skillLevel: 'BEGINNER',
    publisher: 'Noctra Press',
    author: 'Luna',
    illustrator: 'Sol',
    freeGuidebookUrl: null,
    isOwnBrand: false,
    isPublished: true,
    updatedAt: '2026-12-10T00:00:00Z',
    variants: [
      {
        id: variantA,
        productId,
        sku: 'MOON-STD',
        slug: 'moon-std',
        nameVi: 'Tiêu chuẩn',
        nameEn: 'Standard',
        price: 550000,
        salePrice: null,
        saleStartAt: null,
        saleEndAt: null,
        stockQuantity: 4,
        lowStockThreshold: 2,
        allowOrder: false,
        isPreOrder: false,
        etaText: 'Có sẵn',
        etaDate: null,
        isLimited: false,
        cardCount: 78,
        cardSizeMm: '70x120',
        paperGsm: '350 GSM',
        cardFinish: 'Matte',
        edgeFinish: 'Gold',
        boxType: 'Rigid',
        guidebookType: 'PRINTED',
        guidebookLang: 'EN',
        warehouseCode: 'HCM',
        isActive: true,
        sortOrder: 0,
        stockMode: 'IN_STOCK',
        isOnSale: false,
        effectivePrice: 550000,
      },
      {
        id: variantB,
        productId,
        sku: 'MOON-COL',
        slug: 'moon-col',
        nameVi: 'Sưu tầm',
        nameEn: 'Collector',
        price: 890000,
        salePrice: null,
        saleStartAt: null,
        saleEndAt: null,
        stockQuantity: 1,
        lowStockThreshold: 2,
        allowOrder: true,
        isPreOrder: false,
        etaText: '10–14 ngày',
        etaDate: null,
        isLimited: true,
        cardCount: 78,
        cardSizeMm: '70x120',
        paperGsm: '400 GSM',
        cardFinish: 'Linen',
        edgeFinish: 'Antique Gold',
        boxType: 'Magnetic',
        guidebookType: 'PRINTED',
        guidebookLang: 'EN',
        warehouseCode: 'HCM',
        isActive: true,
        sortOrder: 1,
        stockMode: 'ORDER',
        isOnSale: false,
        effectivePrice: 890000,
      },
    ],
    translations: [
      { id: 't-vi', productId, locale: 'vi', title: 'Bài Mặt Trăng', shortSummary: 'Tóm tắt VI', storyMarkdown: 'Nội dung VI' },
    ],
    media: [
      { id: 'm1', productId, variantId: null, mediaType: 'IMAGE', url: '/assets/placeholders/deck-placeholder.png', publicId: 'whispering/products/m1', role: 'COVER', sortOrder: 0 },
      { id: 'm2', productId, variantId: null, mediaType: 'IMAGE', url: '/assets/branding/og-default.png', publicId: 'whispering/products/m2', role: 'GALLERY', sortOrder: 1 },
    ],
    tags: [],
  };
  let mediaPayloads: unknown[] = [];

  await page.route('**/api/v1/admin/products**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    const url = new URL(req.url());
    const pathname = url.pathname.replace('/api/v1', '');
    const headers = {
      'access-control-allow-origin': req.headers()['origin'] || 'http://127.0.0.1:3100',
      'access-control-allow-credentials': 'true',
    };
    if (pathname === '/admin/products' && req.method() === 'GET') {
      await route.fulfill({ headers, json: { success: true, data: [productDetail], meta: { page: 1, limit: 24, total: 1 } } });
      return;
    }
    if (pathname === `/admin/products/${productId}` && req.method() === 'GET') {
      await route.fulfill({ headers, json: { success: true, data: productDetail } });
      return;
    }
    if (pathname === `/admin/products/${productId}/media` && req.method() === 'PUT') {
      const body = req.postDataJSON() as { media: typeof productDetail.media };
      mediaPayloads.push(body.media);
      productDetail = {
        ...productDetail,
        media: body.media.map((item, idx) => ({ ...item, id: `m-saved-${idx}`, productId })),
      };
      await route.fulfill({ headers, json: { success: true, data: productDetail.media } });
      return;
    }
    return route.fallback();
  });

  // 1. SettingsPage lazy-load + ?tab= persistence across reload
  await page.goto('/admin/cai-dat');
  await expect(page.getByRole('tab', { name: 'Cấu hình cửa hàng', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(calls.some((c) => c.path === '/admin/banners')).toBe(false);
  expect(calls.some((c) => c.path === '/admin/staff')).toBe(false);
  expect(calls.some((c) => c.path === '/admin/policies')).toBe(false);
  expect(calls.some((c) => c.path === '/admin/audit-logs')).toBe(false);

  await page.getByRole('tab', { name: 'Chính sách', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/cai-dat\?tab=policies/);
  await expect.poll(() => calls.some((c) => c.path === '/admin/policies')).toBe(true);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Chính sách', exact: true })).toHaveAttribute('aria-selected', 'true');

  // 2. PromotionsPage 2 tabs (no members tab) + dedicated AccountsPage (/admin/tai-khoan) 2 tabs
  await page.goto('/admin/khuyen-mai');
  await expect(page.getByRole('tab', { name: 'Voucher', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Mức trần & Sinh nhật', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Thành viên', exact: true })).toHaveCount(0);

  await page.goto('/admin/tai-khoan');
  await expect(page.getByRole('tab', { name: 'Thành viên', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => calls.some((c) => c.path === '/admin/customers')).toBe(true);
  await page.getByRole('tab', { name: 'Nhân sự', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/tai-khoan\?tab=staff/);
  await expect.poll(() => calls.some((c) => c.path === '/admin/staff')).toBe(true);

  // 3. ProductsPage 2 tabs + ProductEditor 4-tab modal (new lock -> unlock, unsaved guard, translations, media gallery)
  await page.goto('/admin/san-pham');
  await expect(page.getByRole('tab', { name: 'Sản phẩm & Kho', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Combo', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/san-pham\?tab=combos/);
  await page.getByRole('tab', { name: 'Sản phẩm & Kho', exact: true }).click();

  // New product uses a 3-step wizard and locks steps 2..3 until general info is saved
  await page.getByRole('button', { name: 'Thêm sản phẩm', exact: true }).click();
  const newDialog = page.getByRole('dialog');
  await expect(newDialog.getByRole('button', { name: /Biến thể & Tồn kho/ })).toBeDisabled();
  await expect(newDialog.getByRole('button', { name: /Hình ảnh & Video/ })).toBeDisabled();
  await expect(newDialog.getByRole('tab', { name: /Mô tả chi tiết/ })).toHaveCount(0);
  await newDialog.getByRole('button', { name: 'Đóng', exact: true }).click();

  // Existing product: unsaved guard + translations + visual media actions
  await page.getByRole('button', { name: 'Chỉnh sửa ↗', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('tab', { name: /Biến thể & Tồn kho/ })).toBeEnabled();

  // Trigger unsaved guard on Tab 1
  await dialog.getByLabel('Tên tiếng Việt', { exact: true }).fill('Bài Mặt Trăng (Sửa)');
  await dialog.getByRole('tab', { name: /Biến thể & Tồn kho/ }).click();
  await expect(dialog.locator('.erp-unsaved-bar')).toBeVisible();
  await dialog.getByRole('button', { name: 'Ở lại chỉnh sửa', exact: true }).click();
  await expect(dialog.getByLabel('Tên tiếng Việt', { exact: true })).toHaveValue('Bài Mặt Trăng (Sửa)');
  await dialog.getByRole('tab', { name: /Biến thể & Tồn kho/ }).click();
  await dialog.getByRole('button', { name: 'Tiếp tục chuyển', exact: true }).click();
  await expect(dialog.getByText('MOON-STD', { exact: true })).toBeVisible();

  // Tab 3: Detailed description 4-locale bar preserves unsaved text when switching locales
  await dialog.getByRole('tab', { name: /Mô tả chi tiết/ }).click();
  await expect(dialog.getByText('Đã có mô tả', { exact: true })).toBeVisible();
  await dialog.getByRole('tab', { name: 'English', exact: true }).click();
  await expect(dialog.getByText('Chưa có mô tả', { exact: true })).toBeVisible();
  await dialog.getByLabel('Tóm tắt', { exact: true }).fill('Moon Tarot EN summary');
  await dialog.getByRole('tab', { name: 'Tiếng Việt', exact: true }).click();
  await dialog.getByRole('tab', { name: 'English', exact: true }).click();
  await expect(dialog.getByLabel('Tóm tắt', { exact: true })).toHaveValue('Moon Tarot EN summary');

  // Switch to Tab 4 discarding unsaved translation draft
  await dialog.getByRole('tab', { name: /Hình ảnh & Video/ }).click();
  await dialog.getByRole('button', { name: 'Tiếp tục chuyển', exact: true }).click();
  await expect(dialog.locator('.erp-media-card')).toHaveCount(2);

  // Set second image as COVER
  await dialog.locator('.erp-media-card').nth(1).getByRole('button', { name: 'Đặt làm ảnh bìa', exact: true }).click();
  await expect.poll(() => mediaPayloads.length).toBe(1);
  expect((mediaPayloads[0] as { publicId: string; role: string }[]).map((m) => [m.publicId, m.role])).toEqual([
    ['whispering/products/m1', 'GALLERY'],
    ['whispering/products/m2', 'COVER'],
  ]);

  // Move second image up (reorders sortOrder 0, 1)
  await dialog.locator('.erp-media-card').nth(1).getByRole('button', { name: 'Lên trước', exact: true }).click();
  await expect.poll(() => mediaPayloads.length).toBe(2);
  expect((mediaPayloads[1] as { publicId: string; sortOrder: number }[]).map((m) => [m.publicId, m.sortOrder])).toEqual([
    ['whispering/products/m2', 0],
    ['whispering/products/m1', 1],
  ]);

  // Assign variant to first media card
  await dialog.locator('.erp-media-card').first().locator('select').selectOption(variantB);
  await expect.poll(() => mediaPayloads.length).toBe(3);
  expect((mediaPayloads[2] as { variantId: string | null }[])[0].variantId).toBe(variantB);
});

test('Quick operations: Order row actions + copy modal, SupportInbox header/sync/smart-scroll, Voucher picker & Combo pricing', async ({ page }) => {
  // 1. Staff order quick action + rich order modal + 1-tap copy
  const staffCalls = await mock(page, 'STAFF');
  await page.route('**/api/v1/staff/orders**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    const pathname = new URL(req.url()).pathname.replace('/api/v1', '');
    if (pathname === '/staff/orders' && req.method() === 'GET') {
      await route.fulfill({
        headers: {
          'access-control-allow-origin': req.headers()['origin'] || 'http://127.0.0.1:3100',
          'access-control-allow-credentials': 'true',
        },
        json: {
          success: true,
          data: [
            {
              ...order,
              status: 'PAID',
              discountAmount: 5000,
              discountSource: 'VOUCHER_POINTS',
              customerNote: 'Giao giờ hành chính',
              extraContact: 'Zalo 0909000111',
              trackingCode: 'SPX998877',
            },
          ],
          meta: { page: 1, limit: 24, total: 1 },
        },
      });
      return;
    }
    return route.fallback();
  });

  await page.goto('/admin/don-hang');
  await page.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await expect.poll(() => staffCalls.some((c) => c.path.endsWith('/confirm') && c.method === 'POST')).toBe(true);

  await page.getByRole('button', { name: 'Chi tiết & thao tác ↗', exact: true }).click();
  const orderDialog = page.getByRole('dialog');
  await expect(orderDialog).toContainText('Giao giờ hành chính');
  await expect(orderDialog).toContainText('Zalo 0909000111');
  await expect(orderDialog).toContainText('SPX998877');
  await orderDialog.getByRole('button', { name: 'Sao chép mã đơn', exact: true }).click();
  await expect(orderDialog.getByRole('button', { name: 'Đã sao chép', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  // 2. SupportInbox: header controls, quick filter, selected sync & smart scroll
  let convStatus: 'OPEN' | 'IN_PROGRESS' = 'OPEN';
  let msgCount = 20;
  await page.route('**/api/v1/staff/support/conversations**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    const pathname = new URL(req.url()).pathname.replace('/api/v1', '');
    const headers = {
      'access-control-allow-origin': req.headers()['origin'] || 'http://127.0.0.1:3100',
      'access-control-allow-credentials': 'true',
    };
    if (pathname === '/staff/support/conversations' && req.method() === 'GET') {
      await route.fulfill({
        headers,
        json: {
          success: true,
          data: [
            {
              id: 'conv',
              type: 'ORDER_TICKET',
              ticketCode: 'TK-01',
              status: convStatus,
              displayName: 'Minh Anh',
              subject: 'Hỏi đơn',
              order: { orderCode: order.orderCode, status: 'PAID', completedAt: null },
              contextProduct: { id: 'p1', slug: 'moon-tarot', titleVi: 'Bài Mặt Trăng', titleEn: 'Moon Tarot' },
              customer: { id: 'member', fullName: 'Minh Anh', email: 'm@test.vn', phone: '0909123456' },
              isTicketWindowOpen: true,
            },
            {
              id: 'conv-2',
              type: 'LIVE_CHAT',
              ticketCode: null,
              status: 'OPEN',
              displayName: 'Khách Ẩn Danh',
              subject: null,
              order: null,
              contextProduct: null,
              customer: null,
              isTicketWindowOpen: null,
            },
          ],
          meta: { page: 1, limit: 24, total: 2 },
        },
      });
      return;
    }
    if (pathname === '/staff/support/conversations/conv/messages' && req.method() === 'GET') {
      await route.fulfill({
        headers,
        json: {
          success: true,
          data: Array.from({ length: msgCount }, (_, i) => ({
            id: `msg-${i}`,
            senderType: i % 2 ? 'STAFF' : 'CUSTOMER',
            body: `Nội dung ${i}`,
            attachments: [],
            createdAt: '2026-12-10T00:00:00Z',
          })),
          meta: { total: msgCount },
        },
      });
      return;
    }
    return route.fallback();
  });

  await page.goto('/admin/ho-tro');
  await expect(page.locator('.erp-inbox-list button[aria-pressed]')).toHaveCount(2);
  await page.getByLabel('Lọc nhanh', { exact: true }).fill('TK-01');
  await expect(page.locator('.erp-inbox-list button[aria-pressed]')).toHaveCount(1);
  await page.getByRole('button', { name: /TK-01/ }).click();

  const convHeader = page.locator('.erp-conv-header');
  await expect(convHeader.getByRole('link', { name: /WW26120901/ })).toBeVisible();
  await expect(convHeader.getByRole('link', { name: /Bài Mặt Trăng/ })).toBeVisible();
  await expect(convHeader.getByRole('button', { name: 'Sửa thông tin thành viên', exact: true })).toBeVisible();

  // Smart scroll: scroll to top, poll new message -> stays at top
  const msgBox = page.locator('.erp-messages');
  await expect(msgBox.locator('article')).toHaveCount(20);
  await msgBox.evaluate((el) => {
    el.scrollTop = 0;
    el.dispatchEvent(new Event('scroll'));
  });
  convStatus = 'IN_PROGRESS';
  msgCount = 21;
  await page.getByRole('button', { name: 'Làm mới', exact: true }).click();
  await expect(convHeader).toContainText('Đang xử lý');
  await expect.poll(async () => msgBox.evaluate((el) => el.scrollTop)).toBe(0);

  // 3. Admin: Order quick refund, Voucher visual scope picker, Combo multi-page cache + retail comparison
  await page.unrouteAll();
  const adminCalls = await mock(page, 'ADMIN');
  const catA = '44444444-4444-4444-8444-444444444444';
  const varPage1 = '55555555-5555-4555-8555-555555555555';
  const varPage2 = '66666666-6666-4666-8666-666666666666';
  await page.route('**/api/v1/admin/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fallback();
    const url = new URL(req.url());
    const pathname = url.pathname.replace('/api/v1', '');
    const headers = {
      'access-control-allow-origin': req.headers()['origin'] || 'http://127.0.0.1:3100',
      'access-control-allow-credentials': 'true',
    };
    if (pathname === '/admin/categories' && req.method() === 'GET') {
      await route.fulfill({
        headers,
        json: { success: true, data: [{ id: catA, code: 'TAROT', slug: 'tarot' }], meta: { page: 1, limit: 100, total: 1 } },
      });
      return;
    }
    if (pathname === '/admin/products' && req.method() === 'GET') {
      const p = Number(url.searchParams.get('page') ?? '1');
      const data =
        p === 1
          ? [{ id: 'p1', titleVi: 'Bài Trang 1', titleEn: 'Deck 1', slug: 'deck-1', isPublished: true, variants: [{ id: varPage1, sku: 'SKU-P1', nameVi: 'Bản 1', price: 500000, stockQuantity: 5, etaText: 'Có sẵn' }] }]
          : [{ id: 'p2', titleVi: 'Bài Trang 2', titleEn: 'Deck 2', slug: 'deck-2', isPublished: true, variants: [{ id: varPage2, sku: 'SKU-P2', nameVi: 'Bản 2', price: 300000, stockQuantity: 5, etaText: 'Có sẵn' }] }];
      await route.fulfill({ headers, json: { success: true, data, meta: { page: p, limit: 24, total: 48 } } });
      return;
    }
    return route.fallback();
  });

  // Admin quick refund button opens refund form immediately
  await page.goto('/admin/don-hang');
  await page.getByRole('button', { name: 'Hoàn tiền', exact: true }).click();
  await expect(page.getByRole('dialog').getByLabel('Số tiền đã hoàn (VNĐ)')).toBeVisible();
  await page.keyboard.press('Escape');

  // Voucher visual category picker
  await page.goto('/admin/khuyen-mai');
  await page.getByRole('button', { name: 'Tạo mã giảm giá', exact: true }).click();
  const vDialog = page.getByRole('dialog');
  await vDialog.getByLabel('Mã giảm giá', { exact: true }).fill('TAROT5');
  await vDialog.getByLabel('Mức giảm (thực tế không quá 5% phần hàng nguyên giá)', { exact: true }).fill('5');
  await vDialog.getByLabel('Số tiền giảm tối đa (bắt buộc nếu giảm theo %)', { exact: true }).fill('50000');
  await vDialog.getByRole('combobox', { name: 'Phạm vi áp dụng', exact: true }).selectOption('CATEGORY');
  await vDialog.getByRole('checkbox', { name: /Tarot \(tarot\)/ }).check();
  await vDialog.getByLabel('Bắt đầu', { exact: true }).fill('2026-12-10T00:00');
  await vDialog.getByLabel('Kết thúc', { exact: true }).fill('2026-12-31T23:59');
  await vDialog.getByRole('button', { name: 'Lưu mã giảm giá', exact: true }).click();
  await expect
    .poll(() => adminCalls.find((c) => c.path === '/admin/vouchers' && c.method === 'POST')?.body.scopeTargetIds)
    .toEqual([catA]);

  // Combo multi-page variant cache & retail price comparison warning
  await page.goto('/admin/san-pham?tab=combos');
  await page.getByRole('button', { name: 'Thêm combo', exact: true }).click();
  const cDialog = page.getByRole('dialog');
  await cDialog.locator('select').first().selectOption(varPage1);
  await cDialog.getByRole('button', { name: 'Sau', exact: true }).click();
  await expect(cDialog.locator('select').first()).toContainText('Bài Trang 1 · SKU-P1');
  await cDialog.getByRole('button', { name: 'Thêm món', exact: true }).click();
  await cDialog.locator('select').nth(1).selectOption(varPage2);
  await expect(cDialog.locator('.erp-combo-compare')).toContainText('800.000');
  await cDialog.getByLabel('Giá trọn gói (VNĐ)', { exact: true }).fill('720000');
  await expect(cDialog.locator('.erp-combo-compare')).toContainText('Tiết kiệm 10%');
  await cDialog.getByLabel('Giá trọn gói (VNĐ)', { exact: true }).fill('900000');
  await expect(cDialog.locator('.erp-combo-compare')).toContainText('Cao hơn tổng giá lẻ');
});
