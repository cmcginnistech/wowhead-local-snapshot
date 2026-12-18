# Wowhead local snapshot

Paste a Wowhead link and save the guide as one HTML file. The file keeps the article, icons, and Wowhead’s styling. It leaves out the ads and the Wowhead scripts that make a browser tab use more and more memory.

Tabs still switch. Item tooltips are saved inside the file, so hovering an item does not call Wowhead again. Pictures and stylesheets still load from Wowhead’s image servers, so the page looks right while you are online.

Only `https://wowhead.com` links are accepted.

## Run it on your computer

You need [Node.js](https://nodejs.org) and Google Chrome (or Microsoft Edge).

On Windows, double-click `Start Snapshot App.bat`. It installs the small dependency if needed, then opens http://127.0.0.1:4173.

Or from a terminal:

```bash
npm install
npm start
```

Paste a link such as:

https://www.wowhead.com/forever/guide/classes/mage/frost/bis-gear

The saved file is written to the `snapshots` folder. You can also save one page without opening the app:

```bash
npm run snapshot -- "https://www.wowhead.com/forever/guide/classes/mage/frost/bis-gear"
```

## Run it on Cloudflare’s free plan

The same app can run as a Cloudflare Worker. Cloudflare opens a browser for you, so visitors do not need Chrome installed. The free plan includes about 10 minutes of browser time per day.

1. `npx wrangler login`
2. `npx wrangler kv namespace create SNAPSHOTS`
3. Put the printed namespace id in `wrangler.jsonc` under `kv_namespaces`. The id already in that file belongs to the original deploy, so replace it with yours.
4. `npm run deploy`
5. `npx wrangler secret put SNAPSHOT_TOKEN` and type a passphrase.

Open the `workers.dev` address Wrangler prints. The passphrase is required before a page can be saved. Saved pages are stored in your Cloudflare account, not on the computer that clicked the button.
