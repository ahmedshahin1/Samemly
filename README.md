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

Look for **Catalog + room preview · v0.2.0** under the workspace heading. The Windows launcher will stop with a message if an older copy still owns port 3000. Close that old terminal and open the new launcher again. The browser stores photos, imported products, and projects in IndexedDB on this origin. Use the same URL and browser profile to reopen them. Clearing browser data clears the workspace. This is a single-browser prototype.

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

The preview is a photo composite with approximate positions and scale. Existing room furniture stays visible. If a merchant photo cannot be isolated cleanly, it appears below the room as a reference photo. If a photo cannot be fetched, the result reports how many products actually appear. Allow access to the merchant site to retrieve current product images.

## Optional zero-cost model providers

Copy `.env.example` to `.env.local` and configure any installed models. Restart Samemly after changing the file. The default plan is guided. The product-photo room preview works with the bundled model independently of either optional provider.

- For live planning, start [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) on port 18081 on loopback with a model such as [Qwen 2.5 Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). Set `SAMEMLY_LLM_URL` and the optional model name and API key. The language model receives the brief and shortlisted product names.
- For room concepts, install a compatible [stable-diffusion.cpp CPU build](https://github.com/leejet/stable-diffusion.cpp/releases/tag/master-1037-5d33b1b) and a complete [SD1.5 GGUF checkpoint](https://huggingface.co/second-state/stable-diffusion-v1-5-GGUF). Review the model license. Set the executable and model paths in `.env.local`. The room preview is normalized to 384 × 256 and passed to the local executable when available. Rendering can take several minutes. The separate AI study may change product appearance and room details.

The example room photograph is from [Unsplash](https://images.unsplash.com/photo-1616486338812-3dadae4b4ace) under the [Unsplash license](https://unsplash.com/license).
