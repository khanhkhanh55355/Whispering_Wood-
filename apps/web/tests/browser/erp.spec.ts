import { assertPolish } from './polish.assertions';
﻿import { test, expect, type Page } from "@playwright/test";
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
  options: { status?: string; mustChange?: boolean; forbidden?: boolean } = {},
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
      "access-control-allow-origin": "http://127.0.0.1:3100",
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
    let data: unknown = [];
    let meta = { page: 1, limit: 24, total: 0 };
    if (path === "/me") data = user;
    else if (path === "/auth/login") data = { user, accessToken: "mock" };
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
        lateOrders: [],
      };
    else if (path === "/staff/dashboard")
      data = {
        awaitingConfirmation: 1,
        lateOrders: 0,
        openLiveChats: 1,
        openTickets: 0,
      };
    else if (path === "/staff/orders" || path === "/admin/orders") {
      data = [{ ...order, status: options.status ?? "PAID" }];
      meta.total = 1;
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
    } else if (path === "/staff/support/conversations/conv/messages")
      data =
        method === "GET"
          ? [
              {
                id: "msg",
                senderType: "CUSTOMER",
                body: "Xin hỗ trợ",
                attachments: Array.from(
                  { length: 5 },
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
  await expect(page.getByText("Doanh thu thuần · toàn kỳ")).toHaveCount(0);
  await page.goto("/admin/san-pham");
  await expect(page.getByText("MOON-01", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nhập kho từ Excel" })).toHaveCount(
    0,
  );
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
test("existing Ticket remains replyable after 48h and sixth attachment is blocked", async ({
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
for (const width of [320, 768, 1280])
  test(`Admin ERP themes, routes and viewport ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock(page, "ADMIN");
    test.setTimeout(240000);
    for (const path of [
      "/admin",
      "/admin/don-hang",
      "/admin/san-pham",
      "/admin/khuyen-mai",
      "/admin/doi-soat",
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
  await dialog.getByLabel("Tên đường dẫn", { exact: true }).fill("moon-tarot");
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
  await page.getByRole("button", { name: "Thêm trang chính sách" }).click();
  await page.getByLabel("Tên đường dẫn chính sách").fill("doi-tra");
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
  await page.getByLabel("Thời gian giữ chỗ (5–20 phút)").fill("21");
  await page.getByRole("button", { name: "Lưu cài đặt", exact: true }).click();
  expect(
    calls.some((c) => c.method === "PUT" && c.path === "/admin/settings"),
  ).toBe(false);
  await page.getByLabel("Thời gian giữ chỗ (5–20 phút)").fill("15");
  await page.getByRole("button", { name: "Lưu cài đặt", exact: true }).click();
  await expect
    .poll(
      () =>
        calls.find((c) => c.method === "PUT" && c.path === "/admin/settings")
          ?.body.reservationMinutes,
    )
    .toBe(15);
  await page.goto("/admin/khuyen-mai");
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
