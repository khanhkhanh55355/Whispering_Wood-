"use client";
import type { SupportType, TicketStatus } from "@/types/support.types";

export const supportTypes: SupportType[] = ["LIVE_CHAT", "ORDER_TICKET"];

export const ticketStatuses: TicketStatus[] = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

export const CANNED_REPLIES: Record<
  "vi" | "en" | "zh" | "ko",
  { code: string; label: string; text: string }[]
> = {
  vi: [
    {
      code: "/freeship",
      label: "Auto Freeship ≥ 2 bộ",
      text: "Đơn hàng từ 2 bộ trở lên giao SPX Tiêu chuẩn được tự động miễn phí vận chuyển (Auto Freeship) bạn nhé.",
    },
    {
      code: "/sepay",
      label: "Hướng dẫn SEPay VietQR",
      text: "Shop nhận thanh toán chuyển khoản tự động qua mã SEPay VietQR (không nhận COD). Bạn giữ nguyên nội dung chuyển khoản mã đơn để hệ thống tự động xác nhận ngay.",
    },
    {
      code: "/order",
      label: "Thời gian hàng Order",
      text: "Hàng Order/Đặt trước có thời gian dự kiến ghi rõ trên từng phiên bản (thường 10–14 ngày). Nếu đơn có cả hàng có sẵn và hàng Order, shop giao chung 1 đợt khi đủ hàng.",
    },
    {
      code: "/24h",
      label: "Chính sách bảo hành 24h",
      text: "Bạn vui lòng quay video mở hộp liền mạch khi nhận hàng và gửi Ticket hỗ trợ trong vòng 24 giờ kể từ khi đơn vị vận chuyển cập nhật giao hàng thành công để shop kiểm tra và thương lượng phương án hỗ trợ nhanh nhất.",
    },
    {
      code: "/tracking",
      label: "Tra cứu mã vận đơn SPX",
      text: "Khi đơn chuyển sang trạng thái Đang giao, shop sẽ cập nhật mã vận đơn SPX và gửi email tự động; bạn có thể tra cứu trực tiếp tại mục Tra cứu đơn trên website.",
    },
  ],
  en: [
    {
      code: "/freeship",
      label: "Auto Freeship 2+ decks",
      text: "Orders with 2 or more decks via SPX Standard automatically receive free shipping.",
    },
    {
      code: "/sepay",
      label: "SEPay VietQR guide",
      text: "We accept automated SEPay VietQR bank transfers (no COD). Please keep the exact order code in the transfer memo for instant confirmation.",
    },
    {
      code: "/order",
      label: "Order ETA policy",
      text: "Order/Pre-order editions ship according to the listed ETA. Mixed carts ship together once all items arrive.",
    },
    {
      code: "/24h",
      label: "24h unboxing support",
      text: "Please record a continuous unboxing video and open a Support Ticket within 24 hours of carrier delivery confirmation so we can review and arrange support right away.",
    },
    {
      code: "/tracking",
      label: "SPX tracking lookup",
      text: "Once dispatched, we attach the SPX tracking code and email it to you; you can also check anytime via Order Lookup.",
    },
  ],
  zh: [
    { code: "/freeship", label: "满2副自动免运费", text: "SPX 标准配送满 2 副及以上自动免运费。" },
    {
      code: "/sepay",
      label: "SEPay VietQR 说明",
      text: "本店仅支持 SEPay VietQR 自动转账确认（不支持货到付款），请保留完整订单号作为转账备注。",
    },
    {
      code: "/order",
      label: "预订到货周期",
      text: "预订/代购版本将按页面标注的预计到货时间发货；现货与预订混单将在齐货后一并寄出。",
    },
    {
      code: "/24h",
      label: "24小时售后说明",
      text: "签收时请录制完整开箱视频，并在快递显示签收成功后的 24 小时内提交工单，以便本店及时核实并协商售后处理方案。",
    },
    {
      code: "/tracking",
      label: "SPX 物流查询",
      text: "发货后系统将更新 SPX 运单号并发送邮件，您也可以在网站的订单查询页随时查看。",
    },
  ],
  ko: [
    {
      code: "/freeship",
      label: "2개 이상 자동 무료배송",
      text: "SPX 표준 배송 기준 2개 이상 주문 시 자동으로 무료배송이 적용됩니다.",
    },
    {
      code: "/sepay",
      label: "SEPay VietQR 안내",
      text: "SEPay VietQR 자동 이체만 지원합니다(착불 불가). 이체 메모에 주문번호를 그대로 입력해 주세요.",
    },
    {
      code: "/order",
      label: "예약/주문 상품 ETA",
      text: "주문/예약 상품은 안내된 예상 입고일에 맞춰 발송되며, 혼합 주문은 모든 상품 입고 후 일괄 배송됩니다.",
    },
    {
      code: "/24h",
      label: "24시간 개봉 지원",
      text: "수령 시 끊김 없는 개봉 영상을 촬영해 주시고 택배사 배송 완료 업데이트 후 24시간 이내에 티켓을 접수해 주시면 확인 후 신속히 지원 방안을 협의해 드립니다.",
    },
    {
      code: "/tracking",
      label: "SPX 운송장 조회",
      text: "출고 시 SPX 운송장 번호가 이메일로 발송되며 웹사이트 주문 조회에서도 확인 가능합니다.",
    },
  ],
};
