# Native release (M12)

What's in the repo, and what needs an Expo or store account.

## In the repo

- `apps/native/app.json`:
  - Bundle id and package `com.rootedrussian.app`.
  - Icons, adaptive icon and splash, rendered from the web favicon mark.
  - `ITSAppUsesNonExemptEncryption: false`. The app only uses HTTPS, so there are no export-compliance questions.
- `apps/native/eas.json`:
  - `preview`: an internal build, an APK on Android, pointing at the dev API.
  - `production`: store builds against `api.rootedrussian.com`, with build numbers managed remotely and auto-incremented.
- Account deletion: Settings, then Delete account. It deletes the learner's study data and analytics, and cancels a web subscription. Store review needs this.

## Needs Vadim

1. Link the project to EAS. Run these from `apps/native`, signed in to the Expo account that should own the app. `eas init` writes `extra.eas.projectId` and `owner` into `app.json`; commit that change.

   ```bash
   npx eas-cli login
   ```

   ```bash
   npx eas-cli init
   ```

2. Get the developer accounts: an Apple Developer Program membership, and a Google Play Console account.
3. Set up signing:
   - Run `npx eas-cli credentials` and let EAS manage the keys.
   - For `eas submit`, add an App Store Connect API key and a Play service-account key.
4. Deploy the `prod` stage first (`pnpm deploy:prod`), so that `api.rootedrussian.com` exists.
5. Store listings:
   - Name, subtitle, description, keywords and screenshots.
   - A privacy policy URL: `https://rootedrussian.com/privacy`.
   - Data-safety answers: account email, study history, and optional analytics.
6. Payments (M10): RevenueCat project and products, then `REVENUECAT_WEBHOOK_SECRET` on the server. See below.

## Payments switch-on

1. Create the products in App Store Connect and Play Console:
   - Yearly £39.99 and monthly £4.99.
   - A 7-day trial on each.
2. In RevenueCat:
   - Attach the products to an entitlement.
   - Add a webhook to `https://api.rootedrussian.com/api/billing/revenuecat`, with an Authorization header of `Bearer <secret>`.
3. Add `REVENUECAT_WEBHOOK_SECRET` to the server Worker as a secret. The route returns 404 until it exists.
4. Stripe on web works the same way, through Better Auth's Stripe plugin.
5. `PREMIUM_ENFORCED=true` is already on for the web launch, so the stores take part in the same gating as soon as they sell.
