import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  BoostCampaign,
  Category,
  ChatMessage,
  Conversation,
  FraudEvaluation,
  Listing,
  ListingContact,
  NotificationItem,
  PaymentTransaction,
  SavedCard,
  SellerStatsResponse,
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  constructor(private http: HttpClient) {}

  getCategories(): Observable<{ categories: Category[] }> {
    return this.http.get<{ categories: Category[] }>('/api/listings/categories');
  }

  getFeed(filters: Record<string, any>): Observable<{ listings: Listing[]; total: number }> {
    let params = new HttpParams();
    Object.entries(filters).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') {
        params = params.set(key, String(val));
      }
    });
    return this.http.get<{ listings: Listing[]; total: number }>('/api/listings', { params });
  }

  getListingDetail(id: string, lat?: number, lng?: number): Observable<{ listing: Listing }> {
    let params = new HttpParams();
    if (lat !== undefined && lng !== undefined) {
      params = params.set('lat', String(lat)).set('lng', String(lng));
    }
    return this.http.get<{ listing: Listing }>(`/api/listings/${id}`, { params });
  }

  getMyListings(): Observable<{ listings: Listing[] }> {
    return this.http.get<{ listings: Listing[] }>('/api/listings/mine');
  }

  getSavedListings(): Observable<{ listings: Listing[] }> {
    return this.http.get<{ listings: Listing[] }>('/api/listings/saved');
  }

  createListing(formData: FormData): Observable<{ listing: Listing; moderation?: FraudEvaluation }> {
    return this.http.post<{ listing: Listing; moderation?: FraudEvaluation }>('/api/listings', formData);
  }

  updateListing(id: string, formData: FormData): Observable<{ listing: Listing; moderation?: FraudEvaluation }> {
    return this.http.put<{ listing: Listing; moderation?: FraudEvaluation }>(`/api/listings/${id}`, formData);
  }

  checkListingFraud(payload: {
    title: string;
    description: string;
    price: number;
    is_free: boolean;
    listing_type: string;
    brand: string;
    imageCount: number;
  }): Observable<{ moderation: FraudEvaluation }> {
    return this.http.post<{ moderation: FraudEvaluation }>('/api/listings/check-fraud', payload);
  }

  rescanListing(id: string): Observable<{ listing: Listing; moderation: FraudEvaluation }> {
    return this.http.post<{ listing: Listing; moderation: FraudEvaluation }>(`/api/listings/${id}/rescan`, {});
  }

  rescanMyListings(): Observable<{ scanned: number; approved: number; under_review: number; rejected: number }> {
    return this.http.post<{ scanned: number; approved: number; under_review: number; rejected: number }>(
      '/api/listings/rescan-mine',
      {}
    );
  }

  reportListing(
    id: string,
    payload: { reason: string; details?: string }
  ): Observable<{ ok: boolean; reports_count: number; moderation_status: string; message: string }> {
    return this.http.post<{ ok: boolean; reports_count: number; moderation_status: string; message: string }>(
      `/api/listings/${id}/report`,
      payload
    );
  }

  getListingContacts(id: string): Observable<{ contacts: ListingContact[] }> {
    return this.http.get<{ contacts: ListingContact[] }>(`/api/listings/${id}/contacts`);
  }

  updateListingStatus(
    id: string,
    payload: {
      status?: string;
      renew?: boolean;
      sold_to_buyer_id?: string | null;
      sold_channel?: 'platform_contact' | 'outside' | 'unspecified';
    }
  ): Observable<{ listing: Listing }> {
    return this.http.patch<{ listing: Listing }>(`/api/listings/${id}/status`, payload);
  }

  toggleSaveListing(id: string): Observable<{ saved: boolean }> {
    return this.http.post<{ saved: boolean }>(`/api/listings/${id}/save`, {});
  }

  trackShare(id: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`/api/listings/${id}/share`, {});
  }

  addReview(listingId: string, rating: number, comment: string): Observable<any> {
    return this.http.post(`/api/listings/${listingId}/reviews`, { rating, comment });
  }

  // Conversaciones y chat
  getConversations(
    role: 'all' | 'buying' | 'selling' = 'all'
  ): Observable<{ conversations: Conversation[]; unread_total: number }> {
    return this.http.get<{ conversations: Conversation[]; unread_total: number }>(
      `/api/conversations?role=${role}`
    );
  }

  startConversation(payload: {
    listing_id: string;
    initial_message?: string;
    offer_amount?: number;
  }): Observable<{ conversation: Conversation; message: ChatMessage | null }> {
    return this.http.post<{ conversation: Conversation; message: ChatMessage | null }>(
      '/api/conversations',
      payload
    );
  }

  getMessages(conversationId: string): Observable<{ messages: ChatMessage[] }> {
    return this.http.get<{ messages: ChatMessage[] }>(
      `/api/conversations/${conversationId}/messages`
    );
  }

  sendMessage(conversationId: string, formData: FormData): Observable<{ message: ChatMessage }> {
    return this.http.post<{ message: ChatMessage }>(
      `/api/conversations/${conversationId}/messages`,
      formData
    );
  }

  respondOffer(messageId: string, action: 'accepted' | 'declined'): Observable<{ message: ChatMessage }> {
    return this.http.patch<{ message: ChatMessage }>(
      `/api/conversations/messages/${messageId}/offer`,
      { action }
    );
  }

  toggleArchiveConversation(conversationId: string, archived: boolean): Observable<{ ok: boolean; is_archived: boolean }> {
    return this.http.patch<{ ok: boolean; is_archived: boolean }>(
      `/api/conversations/${conversationId}/archive`,
      { archived }
    );
  }

  deleteConversation(conversationId: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`/api/conversations/${conversationId}`);
  }

  deleteMessage(messageId: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`/api/conversations/messages/${messageId}`);
  }

  rateConversationCounterpart(
    conversationId: string,
    rating: number,
    comment: string
  ): Observable<{
    review: any;
    reviewee_role: 'buyer' | 'seller';
    new_rating: number;
    new_reviews_count: number;
  }> {
    return this.http.post<{
      review: any;
      reviewee_role: 'buyer' | 'seller';
      new_rating: number;
      new_reviews_count: number;
    }>(`/api/conversations/${conversationId}/review`, { rating, comment });
  }

  // Estadísticas del vendedor y registro anónimo de visitas al sitio
  getSellerStats(days: 7 | 14 | 30 = 14): Observable<SellerStatsResponse> {
    return this.http.get<SellerStatsResponse>(`/api/stats/seller?days=${days}`);
  }

  trackSiteVisit(payload: {
    visitor_id: string;
    session_id: string;
    path: string;
    referrer?: string;
    utm_source?: string;
    device_type?: string;
  }): Observable<any> {
    return this.http.post('/api/stats/visit', payload);
  }

  // Compra de alcance / Boost (alcance basado en la ciudad)
  estimateBoost(budget: number, days: number, city = 'Ciudad de México'): Observable<any> {
    return this.http.get('/api/boosts/estimate', {
      params: {
        budget: String(budget),
        days: String(days),
        city,
      },
    });
  }

  getMyBoosts(): Observable<{
    campaigns: BoostCampaign[];
    payments: PaymentTransaction[];
    wallet_balance: number;
  }> {
    return this.http.get<{
      campaigns: BoostCampaign[];
      payments: PaymentTransaction[];
      wallet_balance: number;
    }>('/api/boosts/mine');
  }

  createBoost(payload: any): Observable<{
    campaign: BoostCampaign;
    payment: PaymentTransaction;
    wallet_balance: number;
  }> {
    return this.http.post<{
      campaign: BoostCampaign;
      payment: PaymentTransaction;
      wallet_balance: number;
    }>('/api/boosts', payload);
  }

  updateBoostStatus(id: string, status: 'active' | 'paused' | 'cancelled'): Observable<any> {
    return this.http.patch(`/api/boosts/${id}/status`, { status });
  }

  updateBoost(id: string, payload: any): Observable<{ campaign: BoostCampaign; wallet_balance: number }> {
    return this.http.put<{ campaign: BoostCampaign; wallet_balance: number }>(`/api/boosts/${id}`, payload);
  }

  topupWallet(amount: number, cardLast4 = '4242'): Observable<{ wallet_balance: number; receipt_code: string }> {
    return this.http.post<{ wallet_balance: number; receipt_code: string }>('/api/auth/wallet/topup', {
      amount,
      cardLast4,
    });
  }

  getSavedCards(): Observable<{ cards: SavedCard[] }> {
    return this.http.get<{ cards: SavedCard[] }>('/api/auth/payment-methods');
  }

  addSavedCard(payload: {
    holder_name: string;
    card_number: string;
    exp_month: string;
    exp_year: string;
    is_default?: boolean;
  }): Observable<{ card: SavedCard }> {
    return this.http.post<{ card: SavedCard }>('/api/auth/payment-methods', payload);
  }

  setDefaultCard(id: string): Observable<{ card: SavedCard }> {
    return this.http.patch<{ card: SavedCard }>(`/api/auth/payment-methods/${id}/default`, {});
  }

  deleteSavedCard(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`/api/auth/payment-methods/${id}`);
  }

  getAccountSummary(): Observable<{ summary: any }> {
    return this.http.get<{ summary: any }>('/api/auth/account-summary');
  }

  updateMyProfile(payload: { name?: string; bio?: string; city?: string }): Observable<{ user: any }> {
    return this.http.put<{ user: any }>('/api/auth/me', payload);
  }

  getNotifications(): Observable<{ notifications: NotificationItem[]; unread_count: number }> {
    return this.http.get<{ notifications: NotificationItem[]; unread_count: number }>(
      '/api/auth/notifications'
    );
  }

  markNotificationsRead(): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>('/api/auth/notifications/read-all', {});
  }

  deleteNotification(id: string): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>(`/api/auth/notifications/${id}`);
  }

  clearAllNotifications(): Observable<{ ok: boolean }> {
    return this.http.delete<{ ok: boolean }>('/api/auth/notifications');
  }

  // Cobranza legal mexicana (SAT / IVA 16% / CFDI 4.0)
  getBillingConfig(): Observable<any> {
    return this.http.get<any>('/api/billing/config');
  }

  getFiscalProfile(): Observable<{ profile: any }> {
    return this.http.get<{ profile: any }>('/api/billing/fiscal-profile');
  }

  saveFiscalProfile(payload: any): Observable<{ profile: any }> {
    return this.http.put<{ profile: any }>('/api/billing/fiscal-profile', payload);
  }

  topupAdCredit(payload: {
    amount: number;
    payment_method: 'mercadopago' | 'card' | 'spei' | 'oxxo';
    cardLast4?: string;
  }): Observable<any> {
    return this.http.post<any>('/api/billing/topup', payload);
  }

  verifyMercadoPagoPayment(payment_id: string): Observable<any> {
    return this.http.post<any>('/api/billing/mercadopago/verify', { payment_id });
  }

  requestCfdi(transactionId: string): Observable<{ transaction: PaymentTransaction; message: string }> {
    return this.http.post<{ transaction: PaymentTransaction; message: string }>(
      `/api/billing/transactions/${transactionId}/request-cfdi`,
      {}
    );
  }

  // Panel de Administrador (solo role === 'admin')
  getAdminOverview(days = 14): Observable<any> {
    return this.http.get<any>(`/api/admin/overview?days=${days}`);
  }

  moderateListingAdmin(id: string, action: 'approve' | 'reject' | 'delete', note?: string): Observable<{ ok: boolean }> {
    return this.http.patch<{ ok: boolean }>(`/api/admin/listings/${id}/moderate`, { action, note });
  }

  suspendUserAdmin(userId: string, suspend: boolean): Observable<{ ok: boolean }> {
    return this.http.patch<{ ok: boolean }>(`/api/admin/users/${userId}/suspend`, { suspend });
  }

  markCfdiIssuedAdmin(paymentId: string, cfdi_uuid: string): Observable<any> {
    return this.http.patch<any>(`/api/admin/payments/${paymentId}/cfdi`, { cfdi_uuid });
  }
}
