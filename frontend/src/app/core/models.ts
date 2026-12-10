export interface User {
  id: string;
  name: string;
  email: string;
  avatar_url?: string;
  phone?: string;
  address?: string;
  city: string;
  lat: number;
  lng: number;
  bio?: string;
  response_rate: number;
  avg_response_minutes: number;
  wallet_balance: number;
  is_verified: boolean;
  auth_provider?: 'local' | 'google' | 'facebook' | 'microsoft' | 'guest' | string;
  role?: 'user' | 'super_admin';
  avg_rating?: number;
  review_count?: number;
  seller_rating?: number;
  seller_reviews_count?: number;
  buyer_rating?: number;
  buyer_reviews_count?: number;
  created_at: string;
}

export interface RememberedGoogleAccount {
  name: string;
  email: string;
  avatar_url?: string;
}

export interface Category {
  id: number;
  slug: string;
  name: string;
  icon: string;
  listing_type: 'item' | 'service' | 'vehicle' | 'property' | 'job';
  active_count?: number;
}

export interface ListingImage {
  id: string;
  url: string;
  position: number;
  is_cover: boolean;
}

export interface Listing {
  id: string;
  seller_id: string;
  category_id: number;
  category_name?: string;
  category_slug?: string;
  category_icon?: string;
  listing_type: 'item' | 'service' | 'vehicle' | 'property' | 'job';
  title: string;
  price: number;
  is_free: boolean;
  currency: string;
  condition: 'new' | 'used_like_new' | 'used_good' | 'used_fair';
  description: string;
  brand?: string;
  tags: string[];
  availability: 'single' | 'in_stock';
  stock_qty: number;
  delivery_options: {
    public_meetup?: boolean;
    door_pickup?: boolean;
    door_dropoff?: boolean;
    shipping?: boolean;
  };
  extra_attributes?: Record<string, any>;
  hide_from_friends?: boolean;
  city: string;
  neighborhood?: string;
  lat: number;
  lng: number;
  distance_km?: number;
  status: 'active' | 'pending' | 'sold' | 'paused' | 'deleted';
  cover_image?: string;
  image_count?: number;
  images?: ListingImage[];
  is_saved?: boolean;
  saves_count?: number;
  views_count?: number;
  is_boosted?: boolean;
  active_campaign_id?: string | null;
  active_boost?: {
    id: string;
    budget_total: number;
    budget_spent: number;
    impressions_delivered: number;
    clicks_delivered: number;
    ends_at: string;
    status: string;
  } | null;
  seller_name?: string;
  seller_avatar?: string;
  seller_city?: string;
  seller_bio?: string;
  seller_response_rate?: number;
  seller_avg_response_minutes?: number;
  seller_verified?: boolean;
  seller_joined_at?: string;
  seller_rating?: number;
  seller_reviews_count?: number;
  impressions?: number;
  clicks?: number;
  saves?: number;
  chats_count?: number;
  moderation_status?: 'approved' | 'under_review' | 'rejected';
  fraud_score?: number;
  moderation_flags?: FraudFlag[];
  moderation_summary?: string | null;
  moderated_at?: string | null;
  created_at: string;
  renewed_at?: string;
}

export interface FraudFlag {
  code: string;
  severity: 'high' | 'medium' | 'low';
  policy: string;
  message: string;
  points: number;
}

export interface FraudEvaluation {
  status: 'approved' | 'under_review' | 'rejected';
  score: number;
  flags: FraudFlag[];
  summary: string;
  checkedAt: string;
}

export interface Conversation {
  id: string;
  listing_id: string;
  buyer_id: string;
  seller_id: string;
  last_message_preview: string;
  last_message_at: string;
  listing_title: string;
  listing_price: number;
  listing_is_free: boolean;
  listing_currency: string;
  listing_status: string;
  listing_image: string;
  buyer_name: string;
  buyer_avatar: string;
  buyer_rating?: number;
  buyer_reviews_count?: number;
  seller_name: string;
  seller_avatar: string;
  seller_rating?: number;
  seller_reviews_count?: number;
  my_review_rating?: number | null;
  my_review_comment?: string | null;
  is_archived?: boolean;
  unread_count: number;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name?: string;
  sender_avatar?: string;
  message_type: 'text' | 'image' | 'offer' | 'location' | 'system';
  content: string;
  image_url?: string | null;
  offer_amount?: number | null;
  offer_status?: 'pending' | 'accepted' | 'declined' | null;
  location_lat?: number | null;
  location_lng?: number | null;
  location_label?: string | null;
  is_deleted?: boolean;
  is_read: boolean;
  created_at: string;
}

export interface SellerStatsResponse {
  days: number;
  kpis: {
    impressions: number;
    organic_impressions: number;
    boosted_impressions: number;
    impressions_delta: number;
    total_reach: number;
    organic_reach: number;
    boosted_reach: number;
    reach_delta: number;
    clicks: number;
    clicks_delta: number;
    saves: number;
    saves_delta: number;
    shares: number;
    messages_started: number;
    messages_delta: number;
    ctr: number;
    chat_rate: number;
  };
  summary: {
    active_listings: number;
    sold_listings: number;
    sold_to_contacts?: number;
    sold_outside?: number;
    total_contacts?: number;
    total_boost_invested: number;
    total_boost_spent: number;
    active_campaigns: number;
    response_rate: number;
    avg_rating: number;
  };
  daily_series: Array<{
    date: string;
    label: string;
    organic_impressions: number;
    boosted_impressions: number;
    clicks: number;
    saves: number;
    messages: number;
    reach: number;
  }>;
  listings_performance: Array<{
    id: string;
    title: string;
    price: number;
    is_free: boolean;
    status: string;
    cover_image: string;
    impressions: number;
    boosted_impressions: number;
    reach: number;
    clicks: number;
    saves: number;
    chats: number;
    is_boosted: boolean;
  }>;
}

export interface BoostCampaign {
  id: string;
  listing_id: string;
  listing_title?: string;
  listing_price?: number;
  listing_image?: string;
  listing_status?: string;
  budget_total: number;
  budget_spent: number;
  duration_days: number;
  target_city: string;
  target_lat: number;
  target_lng: number;
  target_radius_km: number;
  is_nationwide: boolean;
  estimated_reach_min: number;
  estimated_reach_max: number;
  impressions_delivered: number;
  clicks_delivered: number;
  people_reached?: number;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  starts_at: string;
  ends_at: string;
  created_at: string;
}

export interface PaymentTransaction {
  id: string;
  amount: number;
  subtotal_mxn?: number;
  iva_mxn?: number;
  tax_rate?: number;
  currency: string;
  payment_method: string;
  card_last4?: string;
  gateway_provider?: string;
  sat_product_key?: string;
  cfdi_status?: 'not_requested' | 'requested' | 'issued';
  cfdi_uuid?: string | null;
  status: string;
  receipt_code: string;
  description: string;
  created_at: string;
}

export interface FiscalProfile {
  rfc: string;
  razon_social: string;
  regimen_fiscal: string;
  codigo_postal: string;
  uso_cfdi: string;
  email_facturacion: string;
}

export interface SavedCard {
  id: string;
  brand: string;
  holder_name: string;
  last4: string;
  exp_month: string;
  exp_year: string;
  is_default: boolean;
  created_at: string;
}

export interface ListingContact {
  conversation_id: string;
  buyer_id: string;
  buyer_name: string;
  buyer_avatar?: string;
  last_message_preview: string;
  last_message_at: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  is_read: boolean;
  created_at: string;
}

export const CONDITION_LABELS: Record<string, string> = {
  new: 'Nuevo',
  used_like_new: 'Usado - Como nuevo',
  used_good: 'Usado - Buen estado',
  used_fair: 'Usado - Aceptable',
};

export const STATUS_LABELS: Record<string, string> = {
  active: 'Disponible',
  pending: 'Pendiente',
  sold: 'Vendido',
  paused: 'Pausado',
};

export const PRESET_CITIES = [
  { name: 'Hermosillo', lat: 29.0729, lng: -110.9559 },
  { name: 'Ciudad de México', lat: 19.4326, lng: -99.1332 },
  { name: 'Guadalajara', lat: 20.6597, lng: -103.3496 },
  { name: 'Monterrey', lat: 25.6866, lng: -100.3161 },
  { name: 'Culiacán', lat: 24.8091, lng: -107.394 },
  { name: 'Tijuana', lat: 32.5149, lng: -117.0382 },
  { name: 'Puebla', lat: 19.0414, lng: -98.2063 },
  { name: 'Querétaro', lat: 20.5888, lng: -100.3899 },
];
