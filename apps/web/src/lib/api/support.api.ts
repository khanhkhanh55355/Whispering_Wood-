import type * as S from '@/types/support.types';
import { get, post, segment, uploadSignedMedia } from './client';
export const supportApi = {
  session: (body: S.LiveChatSessionRequest = {}, guestChatToken?: string | null) => post<S.LiveChatSession>('/support/live-chat/session', body, { guestChatToken, quiet: true }),
  liveMessages: (token?: string | null, query?: Pick<S.MessageQuery, 'limit' | 'before'>) => get<S.SupportMessage[]>('/support/live-chat/messages', query, { guestChatToken: token, quiet: true }),
  sendLive: (body: S.SupportMessageRequest, token?: string | null) => post<S.SupportMessage>('/support/live-chat/messages', body, { guestChatToken: token, quiet: true }),
  createTicket: (body: S.CreateTicketRequest) => post<S.CreatedTicket>('/support/tickets', body, { quiet: true }),
  ticketMessages: (code: string, query?: S.MessageQuery) => get<S.SupportMessage[]>(`/support/tickets/${segment(code)}/messages`, query, { quiet: true }),
  sendTicket: (code: string, body: S.TicketMessageRequest) => post<S.SupportMessage>(`/support/tickets/${segment(code)}/messages`, body, { quiet: true }),
  sign: (body: S.MediaSignRequest, token?: string | null) => post<S.MediaUploadSignature>('/support/media/sign', body, { guestChatToken: token, quiet: true }),
  upload: uploadSignedMedia,
};
