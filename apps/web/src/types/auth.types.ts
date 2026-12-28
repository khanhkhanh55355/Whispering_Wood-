import type { ISODate, Locale, MemberTier, Role } from './common.types';
export interface UserProfile {
 id: string; email: string; fullName: string; phone: string | null; role: Role; tier: MemberTier;
 availablePoints: number; lifetimePoints: number; birthday: ISODate | null; preferredLocale: Locale;
 emailVerifiedAt: ISODate | null; mustChangePassword: boolean; totpEnabled?: boolean; totpRequired?: boolean; recoveryCodesRemaining?: number; isSuspended: boolean; isDeleted: boolean; deletionScheduledAt: ISODate | null; createdAt: ISODate;
}
export interface RegisterRequest { email: string; password: string; fullName: string; phone?: string; birthday?: ISODate; preferredLocale?: Locale }
export interface LoginRequest { email: string; password: string; totpCode?: string; recoveryCode?: string }
export interface TotpSetupResult { secret: string; otpauthUrl: string }
export interface TotpConfirmRequest { code: string }
export interface TotpDisableRequest { currentPassword: string; code: string }
export interface GoogleLoginRequest { idToken: string }
export interface AuthSession { user: UserProfile; recoveryCodes?: string[] }
export interface EmailRequest { email: string }
export interface TokenRequest { token: string }
export interface ResetPasswordRequest extends TokenRequest { password: string }
export interface ChangePasswordRequest { currentPassword: string; password: string }
export type DeleteAccountRequest = { password: string; googleIdToken?: never } | { googleIdToken: string; password?: never };
export interface DeleteAccountResult { deletionScheduledAt: ISODate }
export interface UpdateProfileRequest { fullName?: string; phone?: string | null; birthday?: ISODate | null; preferredLocale?: Locale }
export interface AddressInput { fullName: string; phone: string; province: string; district: string; ward: string; street: string; isDefault?: boolean }
export interface CreateAddressRequest extends AddressInput { replaceAddressId?: string }
export type UpdateAddressRequest = Partial<AddressInput>;
export interface Address extends AddressInput { id: string; userId: string; isDefault: boolean; createdAt: ISODate }
export interface PointTransaction { id: string; userId: string; orderId: string | null; type: 'EARN_ORDER' | 'REDEEM_ORDER' | 'REVOKE_REFUND' | 'ADMIN_ADJUST'; points: number; note: string | null; createdAt: ISODate }
export interface MyPoints { availablePoints: number; lifetimePoints: number; tier: MemberTier; transactions: PointTransaction[] }
export interface AdminCreateAccountRequest extends RegisterRequest { role?: 'STAFF' | 'ADMIN' }
export interface AdminUpdateAccountRequest extends UpdateProfileRequest { email?: string; role?: 'STAFF' | 'ADMIN'; isSuspended?: boolean; password?: string; pointsAdjustment?: number; reason: string }
export interface ReasonRequest { reason: string }
