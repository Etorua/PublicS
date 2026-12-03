import { Component } from '@angular/core';
import { FeedComponent } from './feed.component';

@Component({
  selector: 'app-saved-listings',
  standalone: true,
  imports: [FeedComponent],
  template: `<app-feed [savedOnly]="true"></app-feed>`,
})
export class SavedListingsComponent {}
