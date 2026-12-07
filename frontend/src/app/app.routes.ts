import { Routes } from '@angular/router';
import { FeedComponent } from './features/feed/feed.component';
import { SavedListingsComponent } from './features/feed/saved-listings.component';
import { ListingDetailComponent } from './features/listing-detail/listing-detail.component';
import { CreateListingComponent } from './features/create-listing/create-listing.component';
import { InboxComponent } from './features/inbox/inbox.component';
import { MyListingsComponent } from './features/seller-dashboard/my-listings.component';
import { SellerInsightsComponent } from './features/seller-dashboard/seller-insights.component';
import { BoostCampaignsComponent } from './features/seller-dashboard/boost-campaigns.component';
import { SellerFinancesComponent } from './features/seller-dashboard/seller-finances.component';
import { AdminDashboardComponent } from './features/admin/admin-dashboard.component';
import { LegalPagesComponent } from './features/legal/legal-pages.component';
import { SettingsComponent } from './features/settings/settings.component';

export const routes: Routes = [
  { path: '', component: FeedComponent },
  { path: 'saved', component: SavedListingsComponent },
  { path: 'item/:id', component: ListingDetailComponent },
  { path: 'create', component: CreateListingComponent },
  { path: 'inbox', component: InboxComponent },
  { path: 'seller/listings', component: MyListingsComponent },
  { path: 'seller/insights', component: SellerInsightsComponent },
  { path: 'seller/boosts', component: BoostCampaignsComponent },
  { path: 'seller/finances', component: SellerFinancesComponent },
  { path: 'admin', component: AdminDashboardComponent },
  { path: 'settings', component: SettingsComponent },
  { path: 'privacidad', component: LegalPagesComponent, data: { mode: 'privacy' } },
  { path: 'terminos', component: LegalPagesComponent, data: { mode: 'terms' } },
  { path: 'eliminar-cuenta', component: LegalPagesComponent, data: { mode: 'delete' } },
  { path: '**', redirectTo: '' },
];
