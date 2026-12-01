# Demo access instructions

This folder is the **client demo** of the Amigurumi Patterns app and dashboard. It talks to a **staging** server, not to a production system.

## Addresses

| What                                      | Address                                                        | Verified                                                                                                                              |
| ----------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Admin dashboard (online)                  | https://amigurumi-admin-staging.amigurumi-patterns.workers.dev | **Not verified yet**: it is live only after the project owner runs the staging release. The final report states the verified address. |
| Staging API used by the app and dashboard | https://amigurumi-api-staging.amigurumi-patterns.workers.dev   | Reachable and healthy before the release (previous backend); verified again after the release in the final report                     |
| Android app                               | `Amigurumi-Client-Demo.apk` in this folder                     | Built and signature-checked; **not yet installed or run on a phone** (see `FEATURE-STATUS.md`)                                        |

## Accounts

Two demo accounts exist on the staging server:

| Account               | Use it for                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Owner** (dashboard) | Sign in to the dashboard: browse patterns, create and edit articles, upload photos, manage categories, preview, publish, unpublish, archive, settings |
| **Reader** (app)      | Sign in to the app: favourites, reading progress, highlights, sticky notes, My Notebook                                                               |

**The email addresses and passwords are not in this folder, in the repository or in any report.** They were created by the backend and are handed privately to the project owner. If you did not receive them, ask the project owner.

You can also create your own reader account inside the app (Create account). Passwords need at least 10 characters.

## What you can do

1. Install the app (`APK-INSTALLATION-GUIDE-AR.md`).
2. Follow the tour in `CLIENT-DEMO-GUIDE-AR.md` (Arabic).
3. Open the dashboard in a desktop browser, sign in as Owner, edit or create a pattern, publish it, and then pull to refresh in the app: the change appears **without rebuilding the app**.

## Please know

- The patterns and photographs on the server were imported from the client's own sites for review. Their licence status is **pending confirmation**: the owner must confirm rights in the dashboard before anything is released to the public.
- The data on staging can be changed or reset at any time. Do not enter real personal data.
- There are no ads and no push notifications in this demo.
- This is separate from the future Google Play release (different application id and signing key).

## Security reminders

Keep the credentials private. Do not forward the APK publicly: it contains the client's brand files. If a credential is shared by mistake, tell the project owner so it can be rotated.
