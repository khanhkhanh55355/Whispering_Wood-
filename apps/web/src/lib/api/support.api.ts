import type * as S from '@/types/support.types';
import { get, post, segment, uploadSignedMedia } from './client';
export interface TicketHeaderTokens { guestOrderToken?: string | null; guestTicketToken?: string | null }
export const supportApi = {
  session: (body: S.LiveChatSessionRequest = {}, guestChatToken?: string | null, requireTurnstile = false) =>
    post<S.LiveChatSession>('/support/live-chat/session', body, { guestChatToken, quiet: true, ...(requireTurnstile ? { antiBot: 'live_chat' } : {}) }),
  liveMessages: (token?: string | null, query?: Pick<S.MessageQuery, 'limit' | 'before'>) => get<S.SupportMessage[]>('/support/live-chat/messages', query, { guestChatToken: token, quiet: true }),
  sendLive: (body: S.SupportMessageRequest, token?: string | null) => post<S.SupportMessage>('/support/live-chat/messages', body, { guestChatToken: token, quiet: true }),
  createTicket: (body: S.CreateTicketRequest, guestOrderToken?: string | null) => post<S.CreatedTicket>('/support/tickets', body, { guestOrderToken, quiet: true }),
  ticketAccess: (code: string, body: S.TicketCredentials = {}, guestOrderToken?: string | null) => post<{ guestTicketToken: string | null }>(`/support/tickets/${segment(code)}/access`, body, { guestOrderToken, quiet: true }),
  ticketMessages: (code: string, query?: S.MessageQuery, tokens?: TicketHeaderTokens) => get<S.SupportMessage[]>(`/support/tickets/${segment(code)}/messages`, query, { ...tokens, quiet: true }),
  sendTicket: (code: string, body: S.TicketMessageRequest, tokens?: TicketHeaderTokens) => post<S.SupportMessage>(`/support/tickets/${segment(code)}/messages`, body, { ...tokens, quiet: true }),
  sign: (body: S.MediaSignRequest, token?: string | null, tokens?: TicketHeaderTokens) => post<S.MediaUploadSignature>('/support/media/sign', body, { guestChatToken: token, ...tokens, quiet: true }),
  upload: uploadSignedMedia,
};
