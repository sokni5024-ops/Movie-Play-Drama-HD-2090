# Movie Play Drama HD — 100% Free Firebase Spark + Vercel + GitHub Actions Setup Guide

This application is engineered strictly for the **Firebase Spark Free Plan ($0/month, Zero Billing, Zero Cloud Functions)** with **Google AI Studio -> GitHub -> Vercel** deployment and **zero data loss on redeploy**.

---

## 1. Firebase Spark (Free Plan ONLY) Setup

1. Go to [Firebase Console](https://console.firebase.google.com/) and create a project (keep it strictly on the **Spark Free Plan** — never link a billing card).
2. In **Build -> Firestore Database**, click **Create database** in Production mode and select your preferred region.
3. In **Build -> Authentication -> Sign-in method**, enable **Google** (used ONLY inside the hidden `/admin` route so Firestore rules block unauthorized writes; regular visitors NEVER see a login screen).
4. In **Project Settings -> Your apps**, click **Add Web App (`</>`)** and copy your 6 Firebase config values.
5. Deploy `firestore.rules`:
   - Edit `isVerifiedAdminEmail()` in `firestore.rules` if your admin Google email differs from the default, then publish the rules in Firebase Console -> **Firestore Database -> Rules** (or via `firebase deploy --only firestore:rules`).
6. Add your Vercel domain (e.g., `your-channel.vercel.app`) to **Firebase Console -> Authentication -> Settings -> Authorized domains**.

---

## 2. Vercel Deployment & Environment Variables

Push this repository to GitHub, import it in [Vercel](https://vercel.com/), and configure the following Environment Variables in **Vercel -> Project Settings -> Environment Variables**:

| Variable | Description |
| :--- | :--- |
| `VITE_FIREBASE_API_KEY` | Firebase Web API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `your-project.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Your Firebase Project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | `your-project.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Messaging Sender ID |
| `VITE_FIREBASE_APP_ID` | Web App ID |
| `VITE_FIREBASE_DATABASE_ID` | Leave empty for `(default)` database |

`vercel.json` is already configured with SPA rewrites so opening `https://your-site.vercel.app/admin` directly always works.

---

## 3. Enable 100% Free Automated Daily GitHub Actions Backup

Your repo already includes `.github/workflows/auto-backup.yml` and `scripts/backup-firestore.mjs` (runs daily at 02:00 UTC using free GitHub Actions minutes + Firestore REST API — no Blaze plan or paid GCS buckets).

1. In **Firebase Console -> Project Settings -> Service accounts**, click **Generate new private key** to download a service account JSON.
2. In your GitHub repository, open **Settings -> Secrets and variables -> Actions -> New repository secret** and add:
   - `FIREBASE_SERVICE_ACCOUNT_JSON`: Paste the entire contents of the downloaded JSON file.
   - `FIREBASE_PROJECT_ID`: Your Firebase Project ID.
   - `FIREBASE_DATABASE_ID`: `(default)` (or your custom Firestore database ID).
3. Open the **Actions** tab on GitHub and click **Daily Free Firestore JSON Backup -> Run workflow** to test immediately. Backups are saved as 30-day downloadable Artifacts and committed to `backups/`.

---

## 4. First-Time Channel Launch

1. Open `/admin` in your browser.
2. Sign in directly with your Admin Google account (no passcode prompt required).
3. Click **Publish Starter Catalog** on the Dashboard (or start posting your own Movies, Episodes, Ads, Sponsors, Promo Videos, and KHQR Payment Code right away).
