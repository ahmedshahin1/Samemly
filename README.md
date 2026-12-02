# Samemly

Samemly is a local English and Arabic room design studio. Add a room photo, refine a brief, save design versions, and build a furnishing shortlist from a merchant-authorized catalog. The prototype runs with a guided planner by default.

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

The browser stores photos, imported products, and projects in IndexedDB on this origin. Use the same URL and browser profile to reopen them. Clearing browser data clears the workspace. This is a single-browser prototype.

## Push the downloaded source to GitHub

The release ZIP includes `Samemly.bundle` alongside the app folder. To keep the existing Git history, open a terminal in the extracted ZIP and run:

```sh
git clone Samemly.bundle Samemly-git
cd Samemly-git
git remote set-url origin https://github.com/ahmedshahin1/Samemly.git
git push -u origin main
```

If GitHub already has commits, fetch and reconcile them before pushing. Use your own GitHub credentials. Keep room photos, real merchant exports and local settings out of the repository.

## Catalog

Download the CSV template from Catalog. Use data from a merchant-authorized export. List each variant on a separate row and repeat the base product details. Availability values are `in_stock`, `out_of_stock`, and `unknown`. The shortlist only uses explicitly priced, in-stock options in the design currency. It starts empty.

## Optional zero-cost model providers

Copy `.env.example` to `.env.local` and configure any installed models. Restart Samemly after changing the file. With no models configured, Samemly labels the output as a guided plan and shows the original photo.

- For live planning, start [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) on port 18081 on loopback with a model such as [Qwen 2.5 Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF). Set `SAMEMLY_LLM_URL` and the optional model name and API key. The language model receives the brief and shortlisted product names.
- For room concepts, install a compatible [stable-diffusion.cpp CPU build](https://github.com/leejet/stable-diffusion.cpp/releases/tag/master-1037-5d33b1b) and a complete [SD1.5 GGUF checkpoint](https://huggingface.co/second-state/stable-diffusion-v1-5-GGUF). Review the model license. Set the executable and model paths in `.env.local`. The uploaded photo is normalized to 384 × 256 and passed to the local executable. Rendering can take several minutes. The image is a concept with approximate layout and furnishings.

The example room photograph is from [Unsplash](https://images.unsplash.com/photo-1616486338812-3dadae4b4ace) under the [Unsplash license](https://unsplash.com/license).
