# Campusly for LPU

A responsive campus companion for Lovely Professional University, Phagwara, with a real geographic map, block search, walking-route estimates, a services directory, and lost and found.

## Run locally

Requires Node.js 24+ for the local SQLite account store.

```sh
npm install
npm run dev
```

Open http://127.0.0.1:5173/ (or the port printed by Vite).

```sh
npm test
npm run build
npm run preview
```

To run the browser checks, keep the dev server running, install Google Chrome, and run `npm run test:browser` for campus features or `npm run test:accounts` for the account flow. Tests use isolated headless browser profiles and write screenshots and results to `artifacts/browser/`. Account flow tests use a separate test server with an injected Google verifier; they do not enable a fake login in the real app. Set `CAMPUS_BASE_URL` if using a different local port.

## Google accounts

The website includes a Google sign-in dialog, a profile page, an account menu, and sign-out. Google tokens are verified on the server using `google-auth-library`; accounts and hashed sessions persist in SQLite. Sessions use HttpOnly, SameSite cookies, origin validation, CSRF protection, and a single-use nonce challenge. HTTPS origins also use Secure cookies.

Follow [GOOGLE_SIGN_IN_SETUP.md](GOOGLE_SIGN_IN_SETUP.md) to create your Google OAuth Web client and add its public ID to `.env.local`. Google sign-in stays disabled until the client ID is configured. No client secret is required for this Identity Services flow.

`npm run dev` and `npm run preview` include the account API. To run the built app and its account server, use `npm run build` followed by `npm start`. Serving only the static `dist` directory does not provide authentication.

Saved places, reports, recovery notes, and building labels have separate browser storage keys for each verified account. Existing guest records stay in the signed-out view. These campus records are still browser-local and do not sync across devices. The server database stores account profiles and hashed sessions, not campus item reports.

## Features

- Warm ivory and earth tones, readable typography, responsive navigation and layouts.
- Leaflet map with LPU's actual boundary, 138 building footprints, 134 mapped roads/paths and 63 green or sports areas.
- 110 community-mapped named places, including numbered blocks, hostels, food stops, Uni Mall, and Central Library in Block 37.
- Illustrated, geographic Campus, and Esri Satellite views with pan, zoom, fit, and fullscreen.
- The user-supplied 2020 LPU illustration, adapted to the interface palette, with 45 clickable numbered markers and a searchable index of 50 blocks. Departments, residences and auditoriums are linked to dated details; blocks with geographic directory pins can plan walks.
- Search the map index by department (Architecture, Pharmacy, Computer Science), block number, or hostel. The illustration is stored locally and works without remote image requests.
- Block/landmark search, category filters, saved places and cross-feature search.
- Estimated walking routes following the mapped road graph, including an option to avoid mapped stairs. Incomplete routes offer Google Maps.
- Optional location access, requested only when clicking Locate me. Location stays in session; points outside campus show a helpful message.
- Official UMS, library and security links, with LPU's health helpline: 01824-501227.
- Lost/found reports with dates, locations, descriptions and optional compressed photos; search, recovery notes and reunion status.

## Map sources and accuracy

The geographic snapshot was retrieved on 20 November 2026:

- [LPU geography: OpenStreetMap relation 21599790](https://www.openstreetmap.org/relation/21599790). Map data is attributed to OpenStreetMap contributors and distributed under [ODbL 1.0](https://www.openstreetmap.org/copyright). The normalized snapshot is `src/lpu-geography.json`.
- [Community landmark/block coordinates](https://github.com/minalnain-09/campus-navigator/blob/main/places.json). Only factual names, coordinates and block identifiers were transformed into `src/lpu-location-facts.json`; repository code and images were not copied. The duplicate library entry is merged with Block 37.
- [Official LPU library information](https://www.lpu.in/academics/libraries.php/) confirms Block 37 and book-circulation hours.
- [Official LPU healthcare information](https://www.lpu.in/student-services/healthcare.php) supplies emergency services and the helpline.
- [Official LPU security information](https://www.lpu.in/student-services/security.php).
- [LPU's 2024 induction guide](https://www.lpu.in/events/freshmeninduction/download/Freshmen-Induction-Brochure-2024.pdf) lists Student Relationship support in Block 32, Room 100. The interface asks users to confirm the current desk.

This uses real campus geography but is not a university-certified survey. Community pins, entrances, current block names, opening hours and access still need local confirmation. Routes follow the downloaded OpenStreetMap graph with estimated connections of up to 120 m to pins. Distances and times are estimates. Avoiding mapped stairs does not guarantee a fully accessible route. The gate connects to 94 of the other 109 named places in this snapshot. The other 15 destinations offer external directions rather than invented path connections.

The [user-supplied illustrated LPU map](https://www.behance.net/gallery/105159145/LPU-isometric-map-design) by Takur Akhil Teja Talla was published in 2020. Its block labels are historical reference information, separate from geographic coordinates and selected official service facts. The local cropped/palette-adapted artwork is `public/maps/lpu-isometric-2020.webp`; block labels and image hotspots are in `src/lpu-reference.js`. Five index entries appear in the source legend or project closeups without a numbered position on the overview, so no overview hotspot is invented for them.

The [additional community directory](https://github.com/NameisDrac/LpuNavigation/blob/main/site/data/places.js) expands the listed academic blocks, hostels, food, parking and sports locations. Conflicting sports listings retain their source notes.

The [user-supplied LPU virtual tour](https://iviewd.com/lpu2/) informs the visual direction. It is not embedded and its images are not copied.

## Reports and persistence

The Google account backend stores verified profiles and sessions. Campus reports, photos, notes, and bookmarks stay in localStorage in this browser, separately for each account or guest. Example item listings are clearly labeled. Reports and recovery notes are not sent to campus staff or other students.

Older reports are preserved with their original 'Earlier demo' location labels. Their map action is disabled so a fictional location is not silently assigned to a real LPU pin. New reports carry the `lpu-v1` campus version. LPU bookmarks use a separate storage key.

A campus-wide rollout needs a shared reports database, university membership verification, ownership checks, and moderation, plus university verification of locations and access. Signing in with Google identifies a Google account; it does not verify LPU enrollment.

## Implementation

React 19, Vite 6, Leaflet, Lucide, custom CSS and original item illustrations. No map API key is required. The local vector map works without remote tiles; satellite imagery and Google Fonts require internet access and fonts have system fallbacks. The active entry is `src/main.jsx`, with `src/LpuApp.jsx`, `src/LpuMap.jsx`, `src/IllustratedMap.jsx`, `src/CampusExplorer.jsx`, `src/lpu-data.js`, `src/lpu-reference.js`, `src/lpu.css` and `src/explorer.css`.

Earlier GitHub references for campus-navigation and lost-and-found features:

- [CINEC Campus Navigator](https://github.com/LaalithaNiroshan01/cinec-campus-navigator)
- [LostAndFoundOnCampus](https://github.com/gongsir0630/LostAndFoundOnCampus)
- [Campus Navigation System](https://github.com/RishabhArya/Campus-Navigation-System)

Their source code and assets were not copied.
