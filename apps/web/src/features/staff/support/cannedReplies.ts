"use client";
import type { SupportType, TicketStatus } from "@/types/support.types";

export const supportTypes: SupportType[] = ["LIVE_CHAT", "ORDER_TICKET"];

export const ticketStatuses: TicketStatus[] = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"];

export const CANNED_REPLIES: Record<
  "vi" | "en",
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
};
