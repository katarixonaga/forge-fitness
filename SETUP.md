# FORGE setup (one time, about 20 minutes, all free)

Three parts: put the app online (GitHub Pages), create the sync database (Supabase), connect your phone and PC.

## 1. Put the app online (GitHub Pages)

The code repo is public, which is fine: it holds **no data**. Your numbers live in your browser and your private Supabase project.

Run these in PowerShell yourself (GitHub login opens in the browser):

```powershell
cd "C:\Projects Work\forge_fitness"
git add -A
git commit -m "FORGE v1"
gh repo create forge-fitness --public --source . --push
gh api -X POST repos/katarixonaga/forge-fitness/pages -f build_type=workflow
gh workflow run pages.yml -R katarixonaga/forge-fitness --ref main
```

After 1 to 2 minutes the app is live at **https://katarixonaga.github.io/forge-fitness/**.
If a deploy hangs, check https://www.githubstatus.com first.

## 2. Create the sync database (Supabase, free tier)

1. Go to https://supabase.com and sign up (free plan, no card).
2. **New project**: name `forge`, region **Central EU (Frankfurt)**, generate a database password and save it in your password manager. Wait about 2 minutes while it is created.
3. **SQL Editor** → **New query** → paste the whole file `supabase/schema.sql` → **Run**. You should see "Success. No rows returned".
4. **Authentication → URL Configuration**:
   - **Site URL**: `https://katarixonaga.github.io/forge-fitness/` → **Save**.
   - **Redirect URLs** → **Add URL**: `https://katarixonaga.github.io/forge-fitness/**`, and a second one, `http://localhost:4200/**`, for trying it locally.

   The sign-in email sends you back here. Leave the email templates as they are: without your own SMTP server Supabase locks them, and FORGE works with the default link email.
5. **Project Settings → API Keys**: copy the **Project URL** (`https://xxxx.supabase.co`) and the **Publishable key** (`sb_publishable_...`). The legacy `anon` key (`eyJ...`) also works.

   Both are meant to be public. Row Level Security in `schema.sql` makes every row readable only by its owner.

## 3. Connect your devices

On the PC, then again on the phone (Samsung Internet or Chrome):

1. Open the app → **More** → **Cloud sync**.
2. Paste the Project URL and the key → **Save connection**.
3. Enter your email → **Email me a sign-in link**. Use the same email as your Supabase account (see "Login emails" below).
4. Open the **Sign in** link from that email **on the same device, in the same browser**. FORGE opens signed in and syncs.
   - On the phone, the mail app may open links in a different browser. Then long-press **Sign in** → **Copy link address** → paste it into the address bar of the browser where FORGE lives.
   - The link works once and expires after about an hour. Requested on the PC, opened on the phone does not work: send one from each device.
5. On the phone, use the browser menu → **Add to Home screen**. FORGE then runs full-screen like an app.

When both devices are signed in, lock the door:
- Supabase → **Authentication → Sign In / Providers** → turn off **Allow new users to sign up**.
- Nobody else can create an account in your project after that.

## 4. Turn on progress photos (once)

Progress photos need one extra step in Supabase, a private storage bucket:

1. Supabase → **SQL Editor** → **New query**.
2. Paste the whole file `supabase/photos.sql` → **Run**. You should see "Success. No rows returned".
3. In FORGE: **Progress** → **Progress photos** → **Photos**. The first time, FORGE asks you to set a **photo passphrase**.
   - Save it in your password manager straight away. Without it nobody can open the photos, not even with database access.
   - On your second device, the first tap on **Show photos** asks for the same passphrase once.

How the photos are protected:
- FORGE shrinks each photo, removes its metadata (GPS location, camera, time) and encrypts it with your passphrase **on the device**, before it is saved anywhere.
- Supabase only stores the encrypted file, in a private bucket where each account can only reach its own folder.
- **Lock photos on this device** (under Show photos) forgets the key on that device, for example on a shared PC. The passphrase unlocks them again.
- The JSON backup does not contain the photos. To keep your own copy, open a photo and tap **Save to device**.

## Good to know

- **Pause rule.** Free projects pause after 7 days without any activity. Opening FORGE every few days keeps it awake. If it ever pauses: Supabase dashboard → **Restore project**. Your data is kept.
- **Backups.** The free tier has no backups. Once a month: **More** → **Backup (.json)**, and drop the file in OneDrive.
- **Login emails.** Supabase's built-in sender only mails the addresses of your Supabase team, and only about 2 emails per hour. So sign in with the email you used for Supabase, and wait a bit if it says the rate limit is exceeded. You log in once per device, so this rarely matters.
- **Optional: own email sender.** A free SMTP account (for example Brevo or Resend) under **Authentication → Emails → SMTP Settings** removes these limits and unlocks the templates. Add `<p>Your FORGE code: <b>{{ .Token }}</b></p>` to **Magic Link** and **Confirm signup**, and FORGE also accepts that 6-digit code.
- **Offline.** Everything works offline, including workouts in the gym basement. Changes sync when the connection is back.

## Getting your data in

| Source | How | What arrives |
|---|---|---|
| Galaxy Watch Ultra / Samsung Health | Samsung Health → Settings → **Download personal data** → zip the folder → drop it in **More** | Workouts with heart rate, sleep and sleep stages, steps, resting HR, HRV, weight, nutrition |
| Mi Body Composition Scale 2 | Zepp Life → Profile → Settings → Account and security → **Export data** → drop the zip | Weight, body fat, muscle, water, visceral fat, BMR |
| Fitness First body scan (EGYM / seca) | No export exists. Type the numbers in **Gym scan**; only weight is required | Full 29-value composition with segments, muscle guard |
| Foodvisor | Daily totals by hand (**Today → Food**), or let Foodvisor write to Health Connect so the Samsung export carries it, or drop any CSV | Calories, protein, carbs, fat |

Re-importing the same file is always safe. Duplicates are skipped.

You can also import during the first setup (step 1 of the welcome screen). FORGE then offers to start the run at your first weigh-in and fills in your start weight. A start date in the past is fine: the weeks before you began using FORGE are grace weeks, so they earn XP but never cost any. You can change the start date later in **More → Profile & plan**.

## Local development

```powershell
node serve.mjs
```

```powershell
npm test
```

The first command serves the app at http://localhost:4200. The second runs 27 unit tests: plan, energy model, game logic, importers.
