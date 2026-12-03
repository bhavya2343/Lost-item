# Set up Google sign-in and the admin panel

## Create the Google OAuth client

1. Open Google Cloud Console and create or select your project.
2. In **Google Auth Platform**, configure **Branding** and **Audience**. If the app is in testing, add the accounts that will sign in as test users.
3. Under **Clients**, create an OAuth client of type **Web application**. Add the local origin `http://localhost:5173` for local testing and the exact HTTPS origin for your hosted site. Origins include the scheme and hostname, with no path or trailing slash.
4. Copy the client ID. Campusly uses Google Identity Services with a sign-in popup and requires only the client ID.

## Set up local admin access

Copy `.env.example` to `.env.local` if the file does not already exist. Set `GOOGLE_CLIENT_ID` to the OAuth client ID and `ADMIN_EMAILS` to your Google account email. You can assign additional moderators by listing their addresses separated by commas. Use a Gmail or Google Workspace account.

Run `npm run dev`, open `http://localhost:5173`, and sign in with the allowed account. Open **Admin panel** in the account menu. Sign out and back in if a Google Workspace account first signed in before the admin feature was installed.

## Host the panel

GitHub Pages serves static files. Campusly needs its Node.js server and SQLite to verify Google sign-in, collect reports, and save moderation decisions. Connect the GitHub repository to a host that runs Node.js 24+ and supports a persistent disk.

- Build command `npm ci && npm run build`
- Start command `npm start`
- Set `HOST=0.0.0.0` for the hosting service and let it supply `PORT`.
- Set `AUTH_ORIGINS` to the HTTPS origin added to the OAuth client, for example `https://campusly.example.com`.
- Set `GOOGLE_CLIENT_ID` and `ADMIN_EMAILS` in the host’s server environment.
- Set `AUTH_DATABASE_PATH` to a file on the persistent disk, for example `/var/data/campusly.sqlite` if the disk is mounted at `/var/data`.

Once deployed, sign in on the Node-hosted site and open **Admin panel** at `/#admin`. A report submitted from a signed-in account should appear under **Pending**. When you approve it, it should appear on **Lost & found**, including for signed-out visitors. Leave the database on the persistent disk so reports survive restarts and deployments.
