import { PrismaClient, CategoryCode, OriginCountry, TarotSystem, SkillLevel, GuidebookType, Role, Locale } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { canonicalEmail } from '../src/lib/canonical';

const prisma = new PrismaClient();

async function main() {
  await prisma.studio.upsert({where: {slug: 'other'}, create: {slug: 'other', name: 'Studio khác', sortOrder: 9999, isActive: true}, update: {name: 'Studio khác', sortOrder: 9999, isActive: true}});
  const fogAlleyStudio = await prisma.studio.upsert({
    where: { name: 'Fog Alley Studio' },
    create: { slug: 'fog-alley-studio', name: 'Fog Alley Studio', sortOrder: 10, isActive: true },
    update: { isActive: true },
  });
  const whisperingStudio = await prisma.studio.upsert({
    where: { name: 'Whispering Woods Studio' },
    create: { slug: 'whispering-woods-studio', name: 'Whispering Woods Studio', sortOrder: 20, isActive: true },
    update: { isActive: true },
  });
  // 1. StoreSetting (singleton)
  await prisma.storeSetting.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      reservationMinutes: 10,
      isMaintenanceMode: false,
      maintenanceMessage: 'Cửa hàng đang tạm nghỉ kiểm kê. Chúng tôi sẽ mở lại sớm nhất!',
      shopBirthdayMonth: 12,
      shopBirthdayDay: 29,
      messengerPageUrl: 'https://m.me/whisperingwoods.tarot',
    },
  });

  // 2. 5 Danh mục cố định (FR-001)
  const categories = [
    { code: CategoryCode.TAROT, slug: 'tarot', sortOrder: 1 },
    { code: CategoryCode.ORACLE, slug: 'oracle', sortOrder: 2 },
    { code: CategoryCode.LENORMAND, slug: 'lenormand', sortOrder: 3 },
    { code: CategoryCode.ACCESSORY, slug: 'phu-kien', sortOrder: 4 },
    { code: CategoryCode.OTHER, slug: 'khac', sortOrder: 5 },
  ];

  const categoryMap: Record<CategoryCode, string> = {} as Record<CategoryCode, string>;
  for (const cat of categories) {
    const record = await prisma.category.upsert({
      where: { code: cat.code },
      update: { slug: cat.slug, sortOrder: cat.sortOrder },
      create: cat,
    });
    categoryMap[cat.code] = record.id;
  }

  // 3. Tài khoản mẫu DEV (ADMIN, STAFF, MEMBER) — theo rule BR-014
  const adminPass = await bcrypt.hash('Admin@123456', 12);
  const staffPass = await bcrypt.hash('Staff@123456', 12);
  const memberPass = await bcrypt.hash('Member@123456', 12);

  await prisma.user.upsert({
    where: { email: 'admin@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('admin@whisperingwoods.vn') },
    create: {
      email: 'admin@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('admin@whisperingwoods.vn'),
      passwordHash: adminPass,
      fullName: 'Chủ Shop Whispering',
      phone: '0901000001',
      role: Role.ADMIN,
      emailVerifiedAt: new Date(),
      mustChangePassword: false,
    },
  });

  await prisma.user.upsert({
    where: { email: 'staff@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('staff@whisperingwoods.vn') },
    create: {
      email: 'staff@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('staff@whisperingwoods.vn'),
      passwordHash: staffPass,
      fullName: 'Nhân viên CSKH & Kho',
      phone: '0901000002',
      role: Role.STAFF,
      emailVerifiedAt: new Date(),
      mustChangePassword: true,
    },
  });

  await prisma.user.upsert({
    where: { email: 'member@whisperingwoods.vn' },
    update: { canonicalEmail: canonicalEmail('member@whisperingwoods.vn') },
    create: {
      email: 'member@whisperingwoods.vn',
      canonicalEmail: canonicalEmail('member@whisperingwoods.vn'),
      passwordHash: memberPass,
      fullName: 'Khách Thành Viên Mẫu',
      phone: '0909123456',
      role: Role.MEMBER,
      emailVerifiedAt: new Date(),
      availablePoints: 500,
      lifetimePoints: 500,
    },
  });

  // 4. Chính sách động chính thức của shop (đủ 4 ngôn ngữ vi / en / zh / ko)
  const policies: Array<{
    slug: string;
    translations: Record<Locale, { title: string; bodyMarkdown: string }>;
  }> = [
    {
      slug: 'purchase-policy',
      translations: {
        vi: {
          title: 'Chính sách mua hàng của Rừng',
          bodyMarkdown: [
            'Dành cho khách hàng đang hoặc sắp đặt hàng tại Whispering Woods (Rừng Thì Thầm), vui lòng đọc kỹ chính sách bên dưới để đảm bảo quyền lợi của mình.',
            '',
            '## 1. Về đặt cọc & thanh toán',
            '- **Hàng order:** Cọc **70%**, thanh toán **30%** còn lại khi hàng về.',
            '- **Hàng pre-order:** Cọc **50%**, thanh toán **50%** còn lại khi hàng về.',
            '- **Rừng KHÔNG hỗ trợ ship COD** dưới mọi hình thức.',
            '- **Đơn đặt trực tiếp trên website:** Thanh toán chuyển khoản tự động qua **SEPay VietQR** (100% giá trị tiền hàng). Nếu bạn cần đặt cọc từng phần hoặc keep hàng, vui lòng liên hệ CSKH hoặc nhắn tin Fanpage Rừng Thì Thầm để được hỗ trợ.',
            '',
            '> **Lưu ý:** Đơn hàng chỉ được xác nhận sau khi thanh toán tiền cọc. **Shop chỉ gửi hàng khi khách đã thanh toán phần còn lại.**',
            '',
            '## 2. Chính sách keep hàng',
            '- **Cọc 25%:** Keep tối đa **30 ngày**.',
            '- **Cọc 50%:** Keep tối đa **60 ngày**.',
            '- **Cọc 100%:** Với đơn đã thanh toán đủ, Rừng hỗ trợ keep tối đa **1 tháng**.',
            '',
            '> Thời gian keep được tính từ lần cọc đầu tiên. Quá thời hạn trên mà chưa hoàn tất thanh toán, Rừng xin phép hủy đơn và không hoàn lại tiền cọc.',
            '',
            '## 3. Về giao hàng',
            '- **Đơn vị vận chuyển:** **SPX** (gửi mã vận đơn để khách theo dõi khi yêu cầu; đơn đặt qua website được gửi email mã vận đơn tự động).',
            '- **Ưu đãi Freeship:** Đơn hàng có từ **2 bộ bài trở lên** (Tarot, Oracle, Lenormand — tính cả thành phần trong Combo) qua SPX tiêu chuẩn được tự động miễn phí vận chuyển; phụ kiện/vật phẩm khác đi kèm cùng đơn đủ 2 bộ bài cũng được miễn phí ship.',
            '- **Khu vực TP. HCM:** Hỗ trợ giao hỏa tốc qua **Grab, Xanh SM, Be** (nhắn tin Fanpage sau khi thanh toán tiền hàng để chốt giờ giao và phí ship).',
            '- **Đơn hoàn về:** Nếu đơn hàng bị hoàn về do khách không thể nhận hàng, phí ship phát sinh khi gửi lại sẽ do khách hỗ trợ.',
            '- **Thời tiết xấu:** Trong thời tiết xấu, thời gian giao hàng có thể chậm hơn dự kiến **1–2 ngày**.',
            '',
            '### Thời gian gửi hàng dự kiến sau khi khách thanh toán đầy đủ',
            '- **Hàng sẵn:** 1 ngày',
            '- **Hàng order:** 2–3 ngày',
            '- **Hàng pre-order:** 4–5 ngày',
            '',
            '## 4. Một số lưu ý',
            '- **Hộp sản phẩm:** Hàng nhập khẩu có thể móp hoặc xước nhẹ; shop cam kết không giao hộp hỏng nặng.',
            '- **Chính sách:** Khách mua hàng đồng nghĩa với **ĐỒNG Ý CHÍNH SÁCH CỦA SHOP**.',
            '- Vui lòng xem thêm **Chính sách bảo hành & Đổi trả** để nắm quy trình quay video unbox, điều kiện hoàn trả hàng và thời hạn giải quyết bảo hành **24 giờ**.',
          ].join('\n'),
        },
        en: {
          title: 'Purchasing, Deposit & Shipping Policy',
          bodyMarkdown: [
            'For customers currently placing or planning an order with Whispering Woods, please read the policy below carefully to protect your rights.',
            '',
            '## 1. Deposits & Payment',
            '- **Made-to-order items:** **70%** deposit upfront, remaining **30%** upon arrival.',
            '- **Pre-order items:** **50%** deposit upfront, remaining **50%** upon arrival.',
            '- **Cash on Delivery (COD) is NOT supported.**',
            '- **Direct website orders:** Paid 100% upfront via **SEPay VietQR** bank transfer. For partial deposit or item-holding requests, please contact our support team or Fanpage.',
            '',
            '> **Important:** Orders are only confirmed after the deposit or payment is received. **We only dispatch parcels once full payment is completed.**',
            '',
            '## 2. Item Holding (Keep) Policy',
            '- **25% deposit:** Hold for up to **30 days**.',
            '- **50% deposit:** Hold for up to **60 days**.',
            '- **100% payment:** Fully paid orders can be held for up to **1 month**.',
            '',
            '> Holding periods start from the date of the first deposit. If full payment is not completed within the holding window, the order will be cancelled and the deposit is non-refundable.',
            '',
            '## 3. Shipping & Delivery',
            '- **Standard carrier:** **SPX** (tracking code provided upon request, and emailed automatically for website orders).',
            '- **Automatic Free Shipping:** Orders with **2 or more decks** (Tarot, Oracle, Lenormand — including decks inside Combos) qualify automatically for free standard SPX shipping; accessories or other items in the same qualifying order also ship free.',
            '- **Ho Chi Minh City Express:** Instant courier delivery available via **Grab, Xanh SM, or Be** (message our Fanpage after payment to arrange timing and courier fee).',
            '- **Returned parcels:** If a parcel is returned because the recipient could not receive it, reshipping fees are covered by the customer.',
            '- **Severe weather:** Delivery may be delayed by **1–2 days** during bad weather.',
            '',
            '### Estimated Dispatch Time After Full Payment',
            '- **In-stock items:** 1 day',
            '- **Order items:** 2–3 days',
            '- **Pre-order items:** 4–5 days',
            '',
            '## 4. General Notes',
            '- **Packaging:** Imported boxes may show minor scuffs or light dents from international transit; we guarantee we never ship severely damaged boxes.',
            '- **Agreement:** Placing an order constitutes **acceptance of all shop policies**.',
            '- Please review our **Warranty & Return Policy** for mandatory unboxing video rules, return packaging requirements, and the **24-hour** warranty claim window.',
          ].join('\n'),
        },
        zh: {
          title: '购物、定金与配送政策',
          bodyMarkdown: [
            '致正在或即将于 Whispering Woods（低语之森）下单的顾客，请仔细阅读以下政策，以保障您的权益。',
            '',
            '## 1. 定金与付款说明',
            '- **代购/订货商品（Order）：** 支付 **70%** 定金，到货后补齐剩余 **30%**。',
            '- **预售商品（Pre-order）：** 支付 **50%** 定金，到货后补齐剩余 **50%**。',
            '- **本店不支持货到付款（COD）。**',
            '- **网站直接下单：** 通过 **SEPay VietQR** 自动转账全额付款。如需分阶段支付定金或留货服务，请联系客服或粉丝专页协助办理。',
            '',
            '> **重要提示：** 订单仅在收到定金或货款后确认。**本店仅在顾客付清尾款后安排发货。**',
            '',
            '## 2. 留货（Keep）政策',
            '- **支付 25% 定金：** 最长留货 **30 天**。',
            '- **支付 50% 定金：** 最长留货 **60 天**。',
            '- **支付 100% 全款：** 已付清全款的订单最长支持留货 **1 个月**。',
            '',
            '> 留货期限自首次支付定金之日起计算。若逾期未补齐尾款，本店有权取消订单且定金不予退还。',
            '',
            '## 3. 配送与发货时效',
            '- **标准物流：** **SPX**（可提供运单号查询；网站订单发货后将自动通过邮件发送运单号）。',
            '- **满副免运费：** 订单包含 **2 副及以上牌组**（Tarot、Oracle、Lenormand，含套装内牌组）即自动享受 SPX 标准免运费；同单随附的配件或其他商品亦一同免运费。',
            '- **胡志明市同城急送：** 支持 **Grab、Xanh SM、Be** 闪送（付清货款后请联系粉丝专页确认配送时间与运费）。',
            '- **退件重寄：** 如因顾客无法收件导致包裹退回，重新寄出产生的运费需由顾客承担。',
            '- **恶劣天气：** 遇恶劣天气时，配送时效可能较预计顺延 **1–2 天**。',
            '',
            '### 付清全款后的预计发货时间',
            '- **现货商品：** 1 天',
            '- **订货商品（Order）：** 2–3 天',
            '- **预售商品（Pre-order）：** 4–5 天',
            '',
            '## 4. 注意事项',
            '- **外盒说明：** 进口牌盒在运输途中可能出现轻微压痕或划痕；本店承诺绝不发出严重破损的外盒。',
            '- **政策确认：** 下单即视为**同意本店所有购物政策**。',
            '- 请同时查阅**保修与退换政策**，了解必拍开箱视频规范、退货包装要求及签收后 **24 小时** 质保受理时限。',
          ].join('\n'),
        },
        ko: {
          title: '구매, 예약금 및 배송 정책',
          bodyMarkdown: [
            'Whispering Woods에서 주문 중이거나 주문 예정인 고객님께서는 권익 보호를 위해 아래 정책을 꼼꼼히 확인해 주세요.',
            '',
            '## 1. 예약금 및 결제 안내',
            '- **주문 제작/입고 상품(Order):** 선금 **70%**, 상품 입고 시 잔금 **30%** 결제.',
            '- **사전 예약 상품(Pre-order):** 선금 **50%**, 상품 입고 시 잔금 **50%** 결제.',
            '- **착불 결제(COD)는 지원하지 않습니다.**',
            '- **웹사이트 직접 주문:** **SEPay VietQR** 계좌이체로 전액 선결제됩니다. 분할 예약금 결제나 상품 보관이 필요하신 경우 고객센터 또는 팬페이지로 문의해 주세요.',
            '',
            '> **유의사항:** 주문은 예약금 결제 완료 후에만 확정됩니다. **잔금까지 전액 결제가 완료된 경우에만 상품이 발송됩니다.**',
            '',
            '## 2. 상품 보관(Keep) 정책',
            '- **25% 선금:** 최대 **30일** 보관 가능.',
            '- **50% 선금:** 최대 **60일** 보관 가능.',
            '- **100% 완납:** 전액 결제 완료 주문은 최대 **1개월**까지 보관 지원.',
            '',
            '> 보관 기간은 최초 선금 결제일부터 산정됩니다. 기한 내 잔금 결제가 완료되지 않으면 주문은 취소되며 선금은 환불되지 않습니다.',
            '',
            '## 3. 배송 안내',
            '- **기본 택배사:** **SPX** (요청 시 운송장 번호 제공, 웹사이트 주문은 이메일 자동 발송).',
            '- **무료배송 혜택:** **덱 2개 이상**(Tarot, Oracle, Lenormand — 콤보 내 덱 포함) 주문 시 SPX 기본 배송비가 자동 무료 적용되며, 해당 주문에 함께 담긴 액세서리/기타 상품도 무료배송됩니다.',
            '- **호찌민시 퀵배송:** **Grab, Xanh SM, Be** 당일 퀵배송 지원 (상품 결제 후 팬페이지에서 시간 및 배송비 협의).',
            '- **반송 시 재발송비:** 수령 불가로 인해 상품이 반송된 경우, 재발송에 발생하는 배송비는 고객 부담입니다.',
            '- **악천후 지연:** 기상 악화 시 배송이 예정보다 **1–2일** 지연될 수 있습니다.',
            '',
            '### 전액 결제 완료 후 예상 발송 소요 기간',
            '- **즉시 출고 상품:** 1일',
            '- **주문 입고 상품(Order):** 2–3일',
            '- **사전 예약 상품(Pre-order):** 4–5일',
            '',
            '## 4. 유의사항',
            '- **박스 상태:** 수입 상품 특성상 미세한 찍힘이나 스크래치가 있을 수 있으나, 심하게 파손된 박스는 절대 발송하지 않습니다.',
            '- **정책 동의:** 상품 구매 시 **매장의 모든 정책에 동의한 것**으로 간주됩니다.',
            '- 필수 개봉 영상 촬영 방법, 반품 포장 조건 및 배송 완료 후 **24시간** 이내 보증 접수 기한은 **보증 및 교환/반품 정책**을 참고해 주세요.',
          ].join('\n'),
        },
      },
    },
    {
      slug: 'return-policy',
      translations: {
        vi: {
          title: 'Chính sách bảo hành & Đổi trả',
          bodyMarkdown: [
            '> Rừng không cần biết đơn hàng có vấn đề là do bên nào gây ra, nhưng chỉ cần làm đúng quy trình thì Rừng sẵn sàng hỗ trợ giải quyết ngay. Ngược lại, nếu không đúng theo quy trình thì Rừng rất tiếc là không đủ căn cứ để hỗ trợ.',
            '',
            '## 1. Quy trình quay video unbox (bắt buộc)',
            '1. Quay rõ **các mặt** thùng carton (**tem niêm phong nguyên vẹn**).',
            '2. Quay **liên tục, không cắt ghép**.',
            '3. Quay rõ **từng lá bài và sản phẩm đi kèm** để kiểm tra lỗi nếu có. Chỉ xử lý những vấn đề xuất hiện trong video.',
            '',
            '## 2. Thời hạn giải quyết bảo hành (24 giờ)',
            '- Rừng chỉ tiếp nhận và giải quyết bảo hành trong vòng **24 giờ** kể từ khi shipper / đơn vị vận chuyển cập nhật giao hàng thành công.',
            '- Với đơn hàng trên website, trong vòng **24 giờ** sau khi hoàn thành bạn có thể gửi yêu cầu hỗ trợ kèm video/hình ảnh ngay trong chi tiết đơn hàng. Sau **24 giờ**, vui lòng liên hệ Fanpage hoặc CSKH chung.',
            '',
            '## 3. Phương án xử lý (Hoàn tiền, gửi bù, đổi trả)',
            '- Phương án giải quyết cụ thể (**hoàn tiền, gửi bù hoặc đổi trả**) sẽ được **thương lượng trực tiếp giữa shop và khách hàng** dựa trên tình trạng thực tế, do chính sách hỗ trợ và phương án xử lý **tùy thuộc vào quyết định của từng Studio** sản xuất/phát hành.',
            '',
            '## 4. Chi phí vận chuyển đổi trả & Điều kiện hàng hoàn về',
            '- **Chi phí vận chuyển đổi trả:** **Shop chịu hoàn toàn** các chi phí vận chuyển phát sinh cho việc đổi trả hàng đủ điều kiện bảo hành.',
            '- **Tình trạng hàng gửi về:** Khách hàng phải đóng gói cẩn thận, đảm bảo hàng gửi về **không phát sinh thêm vấn đề** (như móp méo, trầy xước hoặc hư hỏng nặng hơn so với tình trạng ban đầu).',
            '- **Video đóng gói hoàn hàng (bắt buộc):** Khách hàng phải đảm bảo **có video quá trình gói hàng hoàn về** để làm căn cứ đối chứng nếu cần.',
            '- **Điều kiện tiếp tục hỗ trợ:** Shop **chỉ tiếp tục hỗ trợ** đổi trả/hoàn tiền nếu hàng hoàn về nguyên vẹn theo đúng tình trạng đã ghi nhận và **không phát sinh thêm vấn đề mới**.',
            '',
            '## 5. Một số lưu ý',
            '- **Hộp:** Hàng nhập khẩu có thể móp/xước nhẹ; shop cam kết không giao hộp hỏng nặng.',
            '- **Chính sách:** Khách mua hàng đồng nghĩa với **ĐỒNG Ý CHÍNH SÁCH CỦA SHOP**.',
          ].join('\n'),
        },
        en: {
          title: 'Warranty & Return Policy',
          bodyMarkdown: [
            '> Regardless of who caused an issue with your order, as long as you follow the required unboxing procedure, Whispering Woods will promptly review and resolve your claim. Unfortunately, without following the procedure, we do not have sufficient evidence to process a claim.',
            '',
            '## 1. Mandatory Unboxing Video Procedure',
            '1. Clearly film **all sides** of the shipping carton showing **intact tamper-evident seals**.',
            '2. Record **continuously in one take** with no cuts or edits.',
            '3. Clearly film **every individual card and included accessory** to inspect for defects. Only issues visible in the video can be processed.',
            '',
            '## 2. Warranty Resolution Window (24 Hours)',
            '- Warranty claims are accepted and resolved **within 24 hours** from the time the carrier updates the shipment as delivered.',
            '- For website orders, you can submit a support request with video/photos directly on your order page within **24 hours** of completion. After **24 hours**, please contact our Fanpage or general support.',
            '',
            '## 3. Resolution Options (Refund, Replacement, or Return)',
            '- The exact resolution (**refund, replacement part/deck, or return/exchange**) is **negotiated directly between the shop and the customer** on a case-by-case basis, as resolution terms **depend on each publisher/Studio’s decision**.',
            '',
            '## 4. Return Shipping Costs & Return Packaging Requirements',
            '- **Return shipping costs:** **The shop covers 100% of return and exchange shipping fees** for eligible warranty cases.',
            '- **Condition of returned items:** The customer must pack the item securely and ensure **no additional damage or new issues** occur in return transit (such as further dents, crushing, or heavier damage).',
            '- **Mandatory return packing video:** The customer must **record a video while packing the return parcel** as evidence for verification if needed.',
            '- **Eligibility to continue support:** The shop will **only proceed with support** if the returned item arrives **without any additional damage or newly incurred issues**.',
            '',
            '## 5. Important Notes',
            '- **Box condition:** Imported decks may have minor dents or light scratches; we guarantee we never ship severely damaged boxes.',
            '- **Policy acceptance:** Purchasing from our shop means you **agree to all shop policies**.',
          ].join('\n'),
        },
        zh: {
          title: '保修与退换政策',
          bodyMarkdown: [
            '> 无论订单问题由哪一方造成，只要您严格按照开箱流程录屏取证，低语之森将立即为您跟进处理；反之若未按流程操作，本店很遗憾将因缺乏依据而无法受理。',
            '',
            '## 1. 开箱视频拍摄规范（必做）',
            '1. 清晰拍摄快递纸箱的**各个侧面**，确保**封口贴完好无损**。',
            '2. **全程一镜到底**，严禁剪辑或拼接。',
            '3. 清晰拍摄**每一张牌面及随附配件**以检查瑕疵。仅处理视频中清晰呈现的问题。',
            '',
            '## 2. 质保受理时限（24 小时）',
            '- 本店仅在快递/物流更新**签收成功后的 24 小时内**受理并解决质保问题。',
            '- 网站订单在完成后的 **24 小时内**可直接于订单详情页提交附带视频/图片的售后工单；超过 **24 小时**请联系粉丝专页或常规客服。',
            '',
            '## 3. 处理方案（退款、补发或退换）',
            '- 具体的处理方式（**退款、补发或退换货**）将由**本店与顾客直接协商决定**，因相关售后方案**取决于各出版工作室（Studio）的具体规定与决定**。',
            '',
            '## 4. 退换运费及退回商品要求',
            '- **退换货运费：** 符合质保条件的退换货，**本店承担全部往返运费**。',
            '- **退回商品状态：** 顾客必须妥善包装，确保寄回的商品**不产生额外问题**（如压痕加深、磕碰或更严重的破损）。',
            '- **打包视频留证（必做）：** 顾客必须**保留退货打包过程的完整视频**，以便必要时核对佐证。',
            '- **继续受理条件：** 本店**仅在退回商品未产生任何新增问题或二次损坏的前提下**继续为您办理退换/退款支持。',
            '',
            '## 5. 注意事项',
            '- **外盒说明：** 进口商品外盒可能有轻微压痕或划痕；本店承诺绝不发出严重破损的外盒。',
            '- **政策确认：** 下单即视为**同意本店所有政策**。',
          ].join('\n'),
        },
        ko: {
          title: '보증 및 교환/반품 정책',
          bodyMarkdown: [
            '> 문제의 원인이 어느 쪽에 있든 안내된 개봉 절차를 정확히 지켜주시면 즉시 확인 후 지원해 드립니다. 반대로 절차를 따르지 않은 경우 확인 근거가 부족해 지원이 어려운 점 양해 부탁드립니다.',
            '',
            '## 1. 개봉 영상 촬영 절차 (필수)',
            '1. 택배 박스의 **모든 면**과 **봉인 스티커가 온전한 상태**를 선명하게 촬영해 주세요.',
            '2. **편집이나 끊김 없이 연속으로** 촬영해 주세요.',
            '3. 하자 확인을 위해 **모든 카드 한 장 한 장과 구성품**을 선명하게 촬영해 주세요. 영상에 확인되는 문제만 처리 가능합니다.',
            '',
            '## 2. 보증 처리 기한 (24시간)',
            '- 보증 및 클레임 처리는 택배사 기준 **배송 완료 업데이트 시점으로부터 24시간 이내**에만 진행됩니다.',
            '- 웹사이트 주문은 완료 후 **24시간 이내** 주문 상세 페이지에서 영상/사진과 함께 직접 문의를 접수할 수 있습니다. **24시간** 경과 후에는 팬페이지 또는 일반 고객센터로 문의해 주세요.',
            '',
            '## 3. 처리 방식 (환불, 재발송 또는 교환/반품)',
            '- 구체적인 처리 방안(**환불, 누락분 재발송 또는 교환/반품**)은 **각 스튜디오(Studio)의 정책 및 결정에 따라 달라지므로** 매장과 고객 간 **개별 협의를 통해 결정**됩니다.',
            '',
            '## 4. 반품 배송비 및 반송 상품 조건',
            '- **교환/반품 배송비:** 보증 대상 주문의 교환/반품에 발생하는 **운송비는 매장이 전액 부담**합니다.',
            '- **반송 상품 상태:** 고객님께서는 반송 과정에서 **추가적인 문제(찌그러짐, 더 심한 파손 등)가 발생하지 않도록** 안전하게 포장해 주셔야 합니다.',
            '- **반품 포장 영상 (필수):** 필요 시 대조 확인을 위해 **반품 포장 과정을 촬영한 영상**을 반드시 보관해 주셔야 합니다.',
            '- **추가 지원 조건:** 매장은 **반송된 상품에 새로운 문제나 추가 손상이 발생하지 않은 경우에만** 교환/환불 지원을 계속 진행합니다.',
            '',
            '## 5. 유의사항',
            '- **박스 상태:** 수입 상품 특성상 미세한 찍힘/스크래치가 있을 수 있으나, 심하게 파손된 박스는 발송하지 않습니다.',
            '- **정책 동의:** 상품 구매 시 **매장의 정책에 동의한 것**으로 간주됩니다.',
          ].join('\n'),
        },
      },
    },
    {
      slug: 'privacy-policy',
      translations: {
        vi: {
          title: 'Chính sách bảo mật thông tin',
          bodyMarkdown: 'Chúng tôi chỉ thu thập thông tin tối thiểu cần thiết để giao hàng, đối soát thanh toán và hỗ trợ khách hàng.',
        },
        en: {
          title: 'Privacy Policy',
          bodyMarkdown: 'We collect only the minimum personal information necessary for delivery, payment reconciliation, and customer support.',
        },
        zh: {
          title: '隐私保护政策',
          bodyMarkdown: '我们仅收集配送、付款对账及客户支持所必需的最少个人信息。',
        },
        ko: {
          title: '개인정보 보호 정책',
          bodyMarkdown: '당사는 배송, 결제 대조 및 고객 지원에 필요한 최소한의 개인정보만 수집합니다.',
        },
      },
    },
    {
      slug: 'disclaimer',
      translations: {
        vi: {
          title: 'Tuyên bố giới hạn nội dung Tarot',
          bodyMarkdown: 'Mọi mô tả, hướng dẫn về bài Tarot mang tính chất tham khảo nghệ thuật và giải trí, không thay thế tư vấn y tế, pháp lý hoặc tài chính.',
        },
        en: {
          title: 'Tarot Content Disclaimer',
          bodyMarkdown: 'All Tarot descriptions and guides are for artistic and entertainment reference only and do not replace medical, legal, or financial advice.',
        },
        zh: {
          title: '塔罗内容免责声明',
          bodyMarkdown: '所有塔罗牌介绍与指引仅作艺术欣赏及娱乐参考，不能替代医疗、法律或财务专业建议。',
        },
        ko: {
          title: '타로 콘텐츠 면책 고지',
          bodyMarkdown: '모든 타로 설명 및 가이드는 예술적·오락적 참고용이며 의료, 법률 또는 재무 상담을 대체하지 않습니다.',
        },
      },
    },
  ];

  for (const p of policies) {
    const page = await prisma.policyPage.upsert({
      where: { slug: p.slug },
      update: {},
      create: { slug: p.slug },
    });
    for (const locale of [Locale.vi, Locale.en, Locale.zh, Locale.ko]) {
      const tr = p.translations[locale];
      await prisma.policyTranslation.upsert({
        where: { policyPageId_locale: { policyPageId: page.id, locale } },
        update: { title: tr.title, bodyMarkdown: tr.bodyMarkdown },
        create: { policyPageId: page.id, locale, title: tr.title, bodyMarkdown: tr.bodyMarkdown },
      });
    }
  }

  // 5. Bộ bài Tarot mẫu (2 bộ đa nguồn gốc & biến thể)
  const luminous = await prisma.product.upsert({
    where: { slug: 'luminous-realms-tarot' },
    update: { studioId: fogAlleyStudio.id, publisher: fogAlleyStudio.name },
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'luminous-realms-tarot',
      titleEn: 'Luminous Realms Tarot',
      titleVi: 'Luminous Realms Tarot : Miền Ánh Sáng',
      originCountry: OriginCountry.CN,
      isOwnBrand: false,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      studioId: fogAlleyStudio.id,
      publisher: fogAlleyStudio.name,
      author: 'Linnea Thorne',
      illustrator: 'Linnea Thorne',
      isPublished: true,
    },
  });

  await prisma.productTranslation.upsert({
    where: { productId_locale: { productId: luminous.id, locale: Locale.vi } },
    update: {},
    create: {
      productId: luminous.id,
      locale: Locale.vi,
      title: 'Luminous Realms Tarot : Miền Ánh Sáng',
      shortSummary: 'Bộ bài Tarot theo chuẩn RWS mang sắc thái ánh trăng dịu nhẹ, phù hợp cả người mới và reader chuyên nghiệp.',
      storyMarkdown: 'Lấy cảm hứng từ những khu rừng tĩnh lặng dưới ánh trăng, từng lá bài mở ra hành trình tự soi chiếu nhẹ nhàng.',
    },
  });

  await prisma.productVariant.upsert({
    where: { sku: 'WW-LUM-STD' },
    update: {},
    create: {
      productId: luminous.id,
      sku: 'WW-LUM-STD',
      slug: 'standard',
      nameVi: 'Bản Tiêu chuẩn (Standard)',
      nameEn: 'Standard Edition',
      price: 968000,
      salePrice: 773000,
      saleStartAt: new Date(Date.now() - 3600 * 1000),
      saleEndAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      stockQuantity: 4,
      lowStockThreshold: 2,
      allowOrder: true,
      etaText: '10–14 ngày',
      cardCount: 78,
      cardSizeMm: '70×120 mm',
      paperGsm: '350gsm',
      cardFinish: 'Cán mờ lì',
      edgeFinish: 'Cạnh trơn',
      boxType: 'Hộp nắp gài',
      guidebookType: GuidebookType.QR_PDF,
      guidebookLang: 'Tiếng Anh / Bản dịch Việt',
      sortOrder: 1,
    },
  });

  await prisma.productVariant.upsert({
    where: { sku: 'WW-LUM-COL' },
    update: {},
    create: {
      productId: luminous.id,
      sku: 'WW-LUM-COL',
      slug: 'collector',
      nameVi: 'Bản Sưu tầm (Collector)',
      nameEn: "Collector's Edition",
      price: 980000,
      stockQuantity: 0,
      lowStockThreshold: 2,
      allowOrder: true,
      etaText: '10–14 ngày',
      etaDate: new Date(Date.now() + 14 * 24 * 3600 * 1000),
      isLimited: true,
      cardCount: 80,
      cardSizeMm: '70×120 mm',
      paperGsm: '400gsm',
      cardFinish: 'Ép kim vàng',
      edgeFinish: 'Mạ cạnh vàng',
      boxType: 'Hộp âm dương',
      guidebookType: GuidebookType.PRINTED,
      guidebookLang: 'Song ngữ Việt–Anh',
      sortOrder: 2,
    },
  });

  const whisperingDeck = await prisma.product.upsert({
    where: { slug: 'whispering-forest-tarot' },
    update: { studioId: whisperingStudio.id, publisher: whisperingStudio.name },
    create: {
      categoryId: categoryMap[CategoryCode.TAROT],
      slug: 'whispering-forest-tarot',
      titleEn: 'Whispering Forest Tarot',
      titleVi: 'Whispering Forest Tarot : Khu Rừng Thì Thầm',
      originCountry: OriginCountry.VN,
      isOwnBrand: true,
      tarotSystem: TarotSystem.RWS,
      skillLevel: SkillLevel.BEGINNER,
      studioId: whisperingStudio.id,
      publisher: whisperingStudio.name,
      author: 'Whispering Woods',
      illustrator: 'Whispering Woods',
      isPublished: true,
    },
  });

  await prisma.productTranslation.upsert({
    where: { productId_locale: { productId: whisperingDeck.id, locale: Locale.vi } },
    update: {},
    create: {
      productId: whisperingDeck.id,
      locale: Locale.vi,
      title: 'Whispering Forest Tarot : Khu Rừng Thì Thầm',
      shortSummary: 'Ấn bản độc quyền từ Whispering Woods với cảm hứng khu rừng đêm tĩnh lặng và chi tiết mạ bạc dịu.',
      storyMarkdown: 'Mỗi lá bài khắc họa thanh âm dịu nhẹ của khu rừng đêm, đồng hành cùng hành trình tự vấn.',
    },
  });

  for (const prod of [luminous, whisperingDeck]) {
    const existingMedia = await prisma.productMedia.count({ where: { productId: prod.id } });
    if (existingMedia === 0) {
      await prisma.productMedia.createMany({
        data: [
          { productId: prod.id, mediaType: 'IMAGE', role: 'COVER', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/cover`, sortOrder: 1 },
          { productId: prod.id, mediaType: 'IMAGE', role: 'SAMPLE_CARD', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/sample`, sortOrder: 2 },
          { productId: prod.id, mediaType: 'IMAGE', role: 'GALLERY', url: '/assets/placeholders/deck-placeholder.png', publicId: `seed/${prod.slug}/gallery`, sortOrder: 3 },
        ],
      });
    }
  }

  await prisma.productVariant.upsert({
    where: { sku: 'WW-FOR-STD' },
    update: {},
    create: {
      productId: whisperingDeck.id,
      sku: 'WW-FOR-STD',
      slug: 'standard',
      nameVi: 'Bản Độc quyền Whispering',
      nameEn: 'Signature Edition',
      price: 640000,
      stockQuantity: 8,
      lowStockThreshold: 3,
      allowOrder: false,
      cardCount: 78,
      cardSizeMm: '70×120 mm',
      paperGsm: '350gsm',
      cardFinish: 'Cán mờ lụa',
      edgeFinish: 'Mạ bạc dịu',
      boxType: 'Hộp nam châm',
      guidebookType: GuidebookType.PRINTED,
      guidebookLang: 'Tiếng Việt',
      sortOrder: 1,
    },
  });

  console.log('Seed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
