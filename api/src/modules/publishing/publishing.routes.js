import { Router } from 'express';
import { auth, authorize, requireVerifiedEmail, validate } from '../../middlewares/index.js';
import c from './publishing.controller.js';
import v from './publishing.validation.js';

// rev8 luong 3: nguoi ban + dang ban (/sellers, /listings) va kiem duyet (/moderation/...).
export const sellersRouter = Router();
sellersRouter.get('/me', auth, authorize('parent'), c.getMySeller);
sellersRouter.post('/apply', auth, authorize('parent'), requireVerifiedEmail, validate(v.applySeller), c.applySeller);
sellersRouter.put('/me', auth, authorize('parent'), validate(v.updateSeller), c.updateMySeller);

export const listingsRouter = Router();
listingsRouter.get('/mine', auth, authorize('parent'), c.getMyListings);
listingsRouter.post('/', auth, authorize('parent'), requireVerifiedEmail, validate(v.createListing), c.createListing);
listingsRouter.post('/:listingId/versions', auth, authorize('parent'), requireVerifiedEmail, validate(v.createVersion), c.createListingVersion);
// Ban nhap phien ban moi (soan rieng, khong dung truyen cua nha / ban dang ban).
listingsRouter.get('/:listingId/draft', auth, authorize('parent'), validate(v.listingOnly), c.getVersionDraft);
listingsRouter.post('/:listingId/draft', auth, authorize('parent'), validate(v.createDraft), c.createVersionDraft);
listingsRouter.delete('/:listingId/draft', auth, authorize('parent'), validate(v.listingOnly), c.discardVersionDraft);

// Gan TRUOC router /moderation cu (keywords / reports giu lai cho Phase 5); duong dan khong trung.
export const moderationReviewRouter = Router();
const mod = [auth, authorize('specialist', 'admin')];
moderationReviewRouter.get('/sellers', ...mod, validate(v.sellerList), c.listSellerApplications);
moderationReviewRouter.post('/sellers/:userId/decision', ...mod, validate(v.sellerDecision), c.decideSeller);
moderationReviewRouter.get('/submissions', ...mod, c.getQueue);
moderationReviewRouter.post('/submissions/:reviewId/claim', ...mod, validate(v.review), c.claimReview);
moderationReviewRouter.get('/submissions/:reviewId', ...mod, validate(v.review), c.getReview);
moderationReviewRouter.post('/submissions/:reviewId/pages/:pageId/view', ...mod, validate(v.viewPage), c.viewPage);
moderationReviewRouter.post('/submissions/:reviewId/decision', ...mod, validate(v.decide), c.decide);
