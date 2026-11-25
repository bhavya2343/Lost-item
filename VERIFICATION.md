# LPU website verification

Verified on 20 November 2026.

Story: a student searches a department or block in the illustrated LPU map, opens its dated source information, switches to the geographic directory to plan a campus walk, and saves lost/found reports in this browser.

## Evidence

| Boundary | Result | Evidence |
| --- | --- | --- |
| Local server | Passed | Vite serves the website at http://127.0.0.1:5173/. |
| Production build | Passed | Vite compiles the application and Leaflet chunk. |
| Illustration asset to map | Passed | Chrome loads the local WebP with 45 clickable numbered markers. Image hotspots stay within the image bounds. |
| Search to source information | Passed | The map index exposes all 50 reference blocks. Architecture selects Block 6; Pharmacy finds Blocks 4 and 7; Computer Science highlights Block 34. |
| Historical label to geographic directory | Passed | Block 37 retains the 2020 Research label while showing the separate Central Library directory record. Architecture has source details without invented geographic directions. |
| UI to geographic data | Passed | The local snapshot contains 138 building outlines, 134 roads/paths, 63 green/sports areas, and 110 named places. All named coordinates remain within the map view bounds. |
| Planner to road graph | Passed | Routes use adjacent mapped nodes and measured edge lengths. The gate connects to 94 of 109 other places. Gate to Library is 1,074 m, about 15 minutes. |
| Incomplete route to UI | Passed | Unconnected destinations clear the previous route line and offer Google Maps. |
| Map controls and lifecycle | Passed | Zoom, fit, fullscreen, and Escape work. Five repeated zoom/tooltip/view changes complete without browser runtime errors. |
| Satellite tiles | Passed | Esri imagery loads. Pending imagery requests can be cancelled with ERR_ABORTED when changing back to Campus; the local maps keep working. |
| Location to planner | Passed with simulated coordinates | Tests simulate permission denial and an on-campus coordinate, verify the message, and use the coordinate as the route origin. Device GPS was not tested. |
| Browser persistence | Passed | Bookmarks, item reports, compressed photos, recovery notes, and reunion status restore after reload. Earlier reports keep their original demo location labels. |
| Desktop and mobile | Passed | Screenshots reviewed at 1440px and 390px. Overview, illustration, geographic routes, directory, and lost/found have no horizontal overflow. |
| Browser runtime | Passed | The final browser run has zero page errors. |

The campus flow runs through scripts/verify-browser.mjs in an isolated test profile. Screenshots and structured results are in artifacts/browser/.

## Google accounts

The account flow runs from the Google Identity Services callback to the Node verification endpoint, SQLite account/session store, HttpOnly cookie, and React profile. Live Google verification needs the user-owned OAuth Web client ID, which has not yet been supplied.

| Boundary | Result | Evidence |
| --- | --- | --- |
| Local configuration | Passed | /api/auth/config reports enabled=false and clientId=null. The real local account page displays a disabled Google button and setup status. |
| Credential validation | Passed with an isolated verifier | Tests reject wrong audience, issuer, expiry, nonce, unverified email, and a verifier signature failure. Production uses Google's official verifyIdToken with the configured audience. |
| Origin and CSRF | Passed | Missing/wrong CSRF and untrusted/missing origins are rejected. A challenge can be consumed only once, including parallel requests with slow bodies. |
| Account identity and persistence | Passed | Google sub preserves the same account when email changes. SQLite records and sessions restore after reopening the store. |
| Session lifecycle | Passed | Opaque HttpOnly, SameSite session cookies restore the profile, expire, rotate on sign-in, and are invalidated by sign-out. |
| Browser profile and storage | Passed with test identities | An isolated browser/server fixture exercises rejection, sign-in, profile, menu, reload, personal bookmarks, sign-out, and signing back in. Guest and account data remain separate. |
| Layout | Passed | Account setup and profile screens were reviewed at 1440px and 390px with no overflow or browser runtime errors. |
| Real Google account | Setup pending | No Google login was performed with a real user account. The public Web client ID must be configured as described in GOOGLE_SIGN_IN_SETUP.md. |

The automated test suite contains 30 data, interface, and account tests. Account browser evidence is in artifacts/browser/account-results.json and the account-*.png screenshots. The injected verifier and Google SDK fixture exist only in isolated tests; the real app has no test-login endpoint.

The connected desktop browser host was unavailable; browser verification used headless Google Chrome with an isolated profile.

## Practical limits

The Behance illustration is a 2020 reference, not a current university survey. Five source-index entries do not have a numbered position on the overview illustration. Their information is available without inventing overview markers. OpenStreetMap footprints and community geographic pins are separate datasets. Entrances, current department assignments, rooms, and accessibility still need university or on-campus confirmation.

Walking distances and pin-to-path connections are estimates. Reports and notes are stored locally, with no shared backend or external delivery. See README.md and the website's Map information dialog for source links and attribution.
