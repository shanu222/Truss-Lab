# TrussLab: Google Play store listing

Copy these into **Play Console → Grow users → Store presence → Main store listing**.

## App details
| Field | Value |
|---|---|
| **App name** (≤ 30) | `TrussLab: Bridge Engineering` |
| **Short description** (≤ 80) | `Design truss bridges, test them with real physics and watch weak ones collapse.` |
| **Category** | Game → **Simulation** (alternative: Puzzle) |
| **Tags** | Simulation, Puzzle, Construction, Educational, Physics, Offline |
| **Contact email** | `shahnawaz@sustainablesolution360.com` |
| **Website** | `https://trusslab.vercel.app` (must be the site that serves `/app-ads.txt`) |
| **Privacy policy** | `https://trusslab.vercel.app/privacy` |

## Full description (≤ 4000)
```
Real engineering. Real collapse.

TrussLab is a bridge-building game powered by a real structural analysis engine. Design a truss, send a car, van, bus or 40-tonne truck across, and let the physics decide. Get it right and the bridge holds. Get it wrong and you'll watch members buckle, snap and fold into the river, then read an engineer's report explaining exactly why.

BUILD LIKE AN ENGINEER
• 15 crossings across 4 worlds: Willow Creek, Iron River, Red Canyon and Failure Files
• Timber, steel hollow sections, cables and road decks, each with real strength, stiffness and cost
• Triangles hold, squares fold: learn why every panel needs a diagonal
• Hit the budget targets to earn all 3 stars

SEE EVERY FORCE
• Live force heat map: tension in blue, compression in red
• Tap any member to see its force, capacity and how hard it worked
• Deflection magnifier shows exactly how your bridge bends under load

REAL PHYSICS, REAL FAILURES
• Direct stiffness method, Euler buckling, steel yield and tension-only cables
• Moving vehicle loads, load factors and deflection limits used by real engineers
• Cinematic collapses with slow motion when something gives way

LEARN FROM THE EXPERTS
• Expert Solution replays narrated step by step, then compared with your design
• Failure Files: fix real historic flaws, like the slender chords of the 1907 Quebec Bridge
• 12 Calc Challenges: method of joints, method of sections and zero-force members, with worked solutions

COMPETE AND COLLECT
• Global leaderboards where every score is re-checked on the server
• 12 achievements to unlock
• Move your progress between devices with a transfer code

MADE FOR PHONES AND TABLETS
• Pinch to zoom, drag to build, undo and redo
• Plays in portrait or landscape
• Works offline. Online features are optional.

Perfect for engineering and architecture students, puzzle fans and anyone who has wondered why bridges look the way they do.
```

## Graphics (all in this folder)
| Asset | File | Spec |
|---|---|---|
| App icon | `icon-512.png` | 512 × 512 PNG |
| Feature graphic | `feature-graphic-1024x500.png` | 1024 × 500 |
| Phone screenshots (captioned, recommended) | `listing/phone-*.png` | 1080 × 1920, upload 4 to 8 |
| Phone screenshots (raw) | `screenshots/phone-*.png`, `screenshots/phone-land-*.png` | 1080 × 1920 / 1920 × 1080 |
| 7-inch tablet | `screenshots/tablet7-*.png` | 1920 × 1200 |
| 10-inch tablet | `screenshots/tablet10-*.png` | 2560 × 1600 |

Suggested order: 1-title, 3-test, 4-collapse, 2-build, 5-win, 7-calc, 6-map, 8-achievements.
Regenerate with `npm run preview` (in one terminal) and `npm run store-assets` (needs `npm i --no-save playwright-core` and Edge or Chrome).

---

# Play Console: App content answers

| Section | Answer |
|---|---|
| **Privacy policy** | `https://trusslab.vercel.app/privacy` |
| **Ads** | **Yes, my app contains ads** |
| **App access** | All functionality is available without special access |
| **Target audience and content** | **13–15, 16–17, 18+** (do **not** select under 13: AdMob is not configured for Families). Appeal to children: **No** |
| **Content rating** (IARC questionnaire) | Category: Game. Violence: none (vehicles fall into water, no people harmed). No sexual content, profanity, drugs or gambling. Users can interact: **Yes** (public leaderboard names; names are filtered and limited). Shares location: No. Digital purchases: No. Expected rating: Everyone / PEGI 3 |
| **News app** | No |
| **COVID-19 tracing** | No |
| **Government app** | No |
| **Financial features** | None |
| **Health** | None |
| **Advertising ID** | **Yes**, used for **Advertising or marketing** and **Analytics** (AdMob) |
| **Data safety** | see below |

## Data safety form
**Does your app collect or share any of the required user data types?** Yes
**Is all user data encrypted in transit?** Yes
**Do you provide a way for users to request that their data is deleted?** Yes (by email, see the privacy policy)

| Data type | Collected | Shared | Optional? | Purposes |
|---|---|---|---|---|
| **Device or other IDs** (advertising ID) | Yes | Yes (Google AdMob) | No | Advertising or marketing, Analytics, Fraud prevention |
| **App interactions** (ad interactions) | Yes | Yes (Google AdMob) | No | Advertising or marketing, Analytics |
| **Approximate location** (from IP, by AdMob) | Yes | Yes (Google AdMob) | No | Advertising or marketing |
| **Diagnostics** (crash logs, by the Ads SDK) | Yes | Yes (Google AdMob) | No | Analytics |
| **Personal info → User IDs** (engineer name + player ID for leaderboards) | Yes | No | **Yes, optional** | App functionality |
| **App activity → Other user-generated content** (bridge designs, scores) | Yes | No | **Yes, optional** | App functionality |

Not collected: name, email, phone, precise location, contacts, photos, audio, files, health, financial info, messages, browsing history.
Processing is not ephemeral. The leaderboard data is stored on the TrussLab server.
