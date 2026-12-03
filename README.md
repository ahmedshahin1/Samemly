# Samemly

Samemly is a local English and Arabic room design studio. Add a room photo, refine a brief, save design versions, and build a furnishing shortlist from Shaheen Farouk Designs. The app generates a product-photo room preview on the first run, using the uploaded room and selected merchant images.

## Run it on Windows

Install [Node.js 24](https://nodejs.org/download). Extract the ZIP to your Desktop and double-click **Start Samemly.cmd** inside the Samemly folder. The launcher installs the pinned dependencies and opens your default browser. Keep the terminal window open while you use the studio. The initial install needs an internet connection.

## Run it from a terminal

Install Node.js 24 and pnpm 11.25.0, then run:

```sh
cd Samemly
pnpm install --frozen-lockfile
pnpm dev
```

Open http://127.0.0.1:3000 in Edge or another browser on that computer. For a production build use `pnpm build` followed by `pnpm start`. Run `pnpm test` for the catalog and planner checks.

Look for **Catalog + room preview · v0.3.0** under the workspace heading. The Windows launcher will stop with a message if an older copy still owns port 3000. Close that old terminal and open the new launcher again. The browser stores photos, imported products, and projects in IndexedDB on this origin. Use the same URL and browser profile to reopen them. Clearing browser data clears the workspace. This is a single-browser prototype.

## Push the downloaded source to GitHub

The release ZIP includes `Samemly.bundle` alongside the app folder. To keep the existing Git history, open a terminal in the extracted ZIP and run:

```sh
git clone Samemly.bundle Samemly-git
cd Samemly-git
git remote set-url origin https://github.com/ahmedshahin1/Samemly.git
git push -u origin main
```

If GitHub already has commits, fetch and reconcile them before pushing. Use your own GitHub credentials. Keep room photos, real merchant exports and local settings out of the repository.

## Shaheen Farouk Designs catalog

Open **Catalog** to browse the merchant's products. In the workspace, **Generate design** uses the furnishing budget and brief to select relevant offers. **Shop the catalog** accepts questions in English or Arabic such as “Find a coffee table under EGP 20,000” and follow-ups such as “Show me cheaper options.” Add a result to your shortlisted design when it fits the remaining budget.

The app reads the merchant's [public WooCommerce Store API](https://shaheenfaroukdesigns.com/wp-json/wc/store/v1/products), with a dated catalog snapshot for first load and network outages. It refreshes on startup and rechecks after six hours when requested. Products and variant options use merchant links and listed EGP prices. A variable product only enters a budget once a priced option is available. Backorders are marked. Confirm final prices, availability, delivery and installation with the merchant. The app sends no room photos, briefs or customer details to the merchant.

To update the bundled snapshot for a new release, run `pnpm catalog:refresh` and review the diff before committing. Refreshes save public product names, categories, prices, availability, and links. No merchant credentials are required.

## Room preview

Upload a JPEG, PNG or WebP, use an EGP budget, and click **Generate design**. Samemly downloads only the matched merchant product photos, isolates them locally with the bundled U²-Net foreground model, and places the cutouts on a copy of the room. You can compare the original and preview and download the result. There is no model download step, GPU requirement, or paid API for this preview.

The local layout is a photo composite with approximate positions and scale. Existing room furniture stays visible. Use **Edit layout** to drag or resize the cutouts. Select **Generate design** again to apply changes and save a new version. Check the coverage warnings and download the generation trace to see the actual inputs and placement checks. If a merchant photo cannot be isolated cleanly, it appears below the room as a reference photo. If a photo cannot be fetched, the result reports how many products actually appear. Allow access to the merchant site to retrieve current product images.

## Optional photoreal editing

The app supports Cloudflare Workers AI with FLUX.2 Klein 4B and a Gemma vision check. This mode requires a Workers Free account and a Workers AI token. Keep the account on Workers Free. The app never auto-upgrades or uses paid API credentials. On the Free plan the provider rejects requests above its daily limit.

Copy `.env.example` to `.env.local`, enter your account ID and access token under `SAMEMLY_CF_ACCOUNT_ID` and `SAMEMLY_CF_TOKEN`, then set `SAMEMLY_CF_FREE_PLAN=confirmed` after checking your plan and opting in to sending the room and product reference images to Workers AI. Restart Samemly. The credentials and room images are excluded from the downloadable generation trace. [Cloudflare free allocation](https://developers.cloudflare.com/workers-ai/platform/pricing/) · [Image editing API](https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/)

The image editor receives the room as the first image followed by up to three product photographs per call. Large selections are rendered in passes. The app checks the final candidate against every product photograph, retries missing or unconfirmed references once, and reports each product it still cannot confirm. The exact product photos remain available in the local layout. A visual check is approximate, and a photoreal result can still distort products.

For optional local text planning, start a [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) server on loopback and use the `SAMEMLY_LLM_*` values. The default plan is guided.

The empty example room photograph is by Alex Tyson. [Unsplash photo](https://unsplash.com/photos/a-white-room-with-a-window-and-wooden-floors-8PHH2yBbG7E) · [Unsplash license](https://unsplash.com/license)
